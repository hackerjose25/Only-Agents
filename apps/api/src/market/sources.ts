import { z } from "zod";
import { ASSETS, ASSET_SYMBOLS, type AssetSymbol } from "./assets.js";
import {
  ATTRIBUTION,
  MAX_QUOTE_AGE_SECONDS,
  snapshotSchema,
  type MarketSnapshot,
} from "./snapshot.js";

/**
 * Upstream market data for the Data Agent. Both APIs are public:
 * - CoinGecko keyless API (https://docs.coingecko.com/docs/keyless-public-api):
 *   about 5 calls/min, attribution required. An optional Demo key
 *   (`x-cg-demo-api-key`) raises the limit. Responses are cached for 60 s.
 * - SaucerSwap REST API (https://docs.saucerswap.finance/api-reference/overview):
 *   no key, 100 requests per 10 s per IP.
 * Anything malformed, missing or stale fails closed; nothing is filled in.
 */

export class DataSourceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DataSourceError";
  }
}

const COINGECKO = "https://api.coingecko.com/api/v3";
const SAUCERSWAP = "https://api.saucerswap.finance";
const CACHE_MS = 60_000;

const coingeckoMarketSchema = z.array(
  z.object({
    id: z.string(),
    current_price: z.number().positive(),
    high_24h: z.number().nullable(),
    low_24h: z.number().nullable(),
    total_volume: z.number().nullable(),
    market_cap: z.number().nullable(),
    price_change_percentage_24h_in_currency: z.number().nullable().optional(),
    price_change_percentage_7d_in_currency: z.number().nullable().optional(),
    last_updated: z.iso.datetime(),
  }),
);
type CoingeckoMarket = z.infer<typeof coingeckoMarketSchema>[number];

const saucerswapTokenSchema = z.object({
  id: z.string(),
  priceUsd: z.number().positive(),
});

export interface MarketSourceOptions {
  readonly fetchImpl?: typeof fetch;
  readonly coingeckoDemoKey?: string | undefined;
  readonly now?: () => number;
}

export class MarketSources {
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private coingeckoCache: { at: number; byId: Map<string, CoingeckoMarket> } | undefined;

  constructor(private readonly options: MarketSourceOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.now = options.now ?? Date.now;
  }

  private async getJson(url: string, headers: Record<string, string> = {}): Promise<unknown> {
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        headers: { accept: "application/json", ...headers },
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new DataSourceError(`${new URL(url).host} is unreachable`);
    }
    if (!response.ok) {
      throw new DataSourceError(`${new URL(url).host} returned HTTP ${String(response.status)}`);
    }
    return response.json();
  }

  private async coingeckoMarkets(): Promise<Map<string, CoingeckoMarket>> {
    if (this.coingeckoCache && this.now() - this.coingeckoCache.at < CACHE_MS) {
      return this.coingeckoCache.byId;
    }
    const ids = ASSET_SYMBOLS.map((s) => ASSETS[s].coingeckoId).join(",");
    const url = `${COINGECKO}/coins/markets?vs_currency=usd&ids=${ids}&price_change_percentage=24h,7d&sparkline=false`;
    const headers: Record<string, string> = this.options.coingeckoDemoKey
      ? { "x-cg-demo-api-key": this.options.coingeckoDemoKey }
      : {};
    const parsed = coingeckoMarketSchema.safeParse(await this.getJson(url, headers));
    if (!parsed.success) throw new DataSourceError("CoinGecko returned an unexpected shape");
    const byId = new Map(parsed.data.map((m) => [m.id, m]));
    this.coingeckoCache = { at: this.now(), byId };
    return byId;
  }

  private async saucerswapPrice(tokenId: string): Promise<number> {
    const parsed = saucerswapTokenSchema.safeParse(
      await this.getJson(`${SAUCERSWAP}/tokens/${tokenId}`),
    );
    if (!parsed.success || parsed.data.id !== tokenId) {
      throw new DataSourceError("SaucerSwap returned an unexpected shape");
    }
    return parsed.data.priceUsd;
  }

  /** Build a validated snapshot from live data, or throw. */
  async snapshot(asset: AssetSymbol): Promise<MarketSnapshot> {
    const { coingeckoId, saucerswapTokenId, name } = ASSETS[asset];
    const [markets, dexPrice] = await Promise.all([
      this.coingeckoMarkets(),
      this.saucerswapPrice(saucerswapTokenId),
    ]);
    const market = markets.get(coingeckoId);
    if (!market) throw new DataSourceError(`CoinGecko has no market for ${coingeckoId}`);
    const now = this.now();
    if (now - Date.parse(market.last_updated) > MAX_QUOTE_AGE_SECONDS * 1000) {
      throw new DataSourceError(`CoinGecko quote for ${asset} is stale`);
    }
    const nowIso = new Date(now).toISOString();
    const spreadBps = Math.round(
      (Math.abs(market.current_price - dexPrice) / market.current_price) * 10_000,
    );
    return snapshotSchema.parse({
      v: 1,
      asset,
      name,
      generatedAt: nowIso,
      coingecko: {
        id: coingeckoId,
        priceUsd: market.current_price,
        change24hPct: market.price_change_percentage_24h_in_currency ?? null,
        change7dPct: market.price_change_percentage_7d_in_currency ?? null,
        high24hUsd: market.high_24h,
        low24hUsd: market.low_24h,
        volume24hUsd: market.total_volume,
        marketCapUsd: market.market_cap,
        lastUpdated: new Date(Date.parse(market.last_updated)).toISOString(),
        sourceUrl: `https://www.coingecko.com/en/coins/${coingeckoId}`,
      },
      saucerswap: {
        tokenId: saucerswapTokenId,
        priceUsd: dexPrice,
        fetchedAt: nowIso,
        sourceUrl: `https://www.saucerswap.finance/token/${saucerswapTokenId}`,
      },
      crossSourceSpreadBps: spreadBps,
      attribution: ATTRIBUTION,
      limitations: [
        "CoinGecko figures are aggregated across exchanges; SaucerSwap is one Hedera DEX.",
        "SaucerSwap documents priceUsd only as 'Token price in USD', not how it is derived.",
        `Quotes older than ${String(MAX_QUOTE_AGE_SECONDS)} s are refused, not served.`,
      ],
    });
  }
}
