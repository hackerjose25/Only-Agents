import { z } from "zod";
import { ASSET_SYMBOLS, ASSETS, type AssetSymbol } from "./assets.js";

/**
 * The Data Agent's product: a market snapshot for one asset from two public
 * sources, with provenance, timestamps and a cross-source spread.
 *
 * Market prices are quotes, not money this system moves, so they are decimals
 * here. Payments and the ledger use integer tinybars only.
 */

export const ATTRIBUTION =
  "Market data provided by CoinGecko (https://www.coingecko.com) and SaucerSwap (https://www.saucerswap.finance).";

/** A quote older than this is stale and must not be sold or used. */
export const MAX_QUOTE_AGE_SECONDS = 900;

const finite = z.number();

export const snapshotSchema = z.strictObject({
  v: z.literal(1),
  asset: z.enum(ASSET_SYMBOLS as [AssetSymbol, ...AssetSymbol[]]),
  name: z.string(),
  generatedAt: z.iso.datetime(),
  coingecko: z.strictObject({
    id: z.string(),
    priceUsd: finite.positive(),
    change24hPct: finite.nullable(),
    change7dPct: finite.nullable(),
    high24hUsd: finite.nullable(),
    low24hUsd: finite.nullable(),
    volume24hUsd: finite.nonnegative().nullable(),
    marketCapUsd: finite.nonnegative().nullable(),
    lastUpdated: z.iso.datetime(),
    sourceUrl: z.url(),
  }),
  saucerswap: z.strictObject({
    tokenId: z.string().regex(/^\d+\.\d+\.\d+$/),
    priceUsd: finite.positive(),
    fetchedAt: z.iso.datetime(),
    sourceUrl: z.url(),
  }),
  /** |coingecko − saucerswap| / coingecko, in basis points. */
  crossSourceSpreadBps: z.number().int().nonnegative(),
  attribution: z.literal(ATTRIBUTION),
  limitations: z.array(z.string()).min(1),
});
export type MarketSnapshot = z.infer<typeof snapshotSchema>;

export type SnapshotProblem = { readonly ok: false; readonly reason: string };

/**
 * Validate a snapshot as a buyer: schema, the asset asked for, the token IDs the
 * buyer expects, and freshness. Data that fails is not used.
 */
export function validateSnapshot(
  raw: unknown,
  asset: AssetSymbol,
  nowMs: number,
): { readonly ok: true; readonly snapshot: MarketSnapshot } | SnapshotProblem {
  const parsed = snapshotSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "snapshot does not match the schema" };
  const snapshot = parsed.data;
  if (snapshot.asset !== asset) return { ok: false, reason: "snapshot is for a different asset" };
  if (
    snapshot.coingecko.id !== ASSETS[asset].coingeckoId ||
    snapshot.saucerswap.tokenId !== ASSETS[asset].saucerswapTokenId
  ) {
    return { ok: false, reason: "snapshot sources do not match the asset" };
  }
  const oldest = Math.min(
    Date.parse(snapshot.coingecko.lastUpdated),
    Date.parse(snapshot.saucerswap.fetchedAt),
  );
  if (nowMs - oldest > MAX_QUOTE_AGE_SECONDS * 1000)
    return { ok: false, reason: "snapshot is stale" };
  if (Date.parse(snapshot.generatedAt) > nowMs + 60_000) {
    return { ok: false, reason: "snapshot is dated in the future" };
  }
  return { ok: true, snapshot };
}
