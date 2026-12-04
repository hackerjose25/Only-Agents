import { describe, expect, it } from "vitest";
import { validateSnapshot } from "./snapshot.js";
import { DataSourceError, MarketSources } from "./sources.js";

// TEST-ONLY: canned upstream responses shaped like CoinGecko and SaucerSwap.
const NOW = Date.parse("2026-12-04T10:00:00.000Z");
const market = (id: string, lastUpdated = "2026-12-04T09:59:00.000Z") => ({
  id,
  current_price: 0.05,
  high_24h: 0.051,
  low_24h: 0.049,
  total_volume: 100,
  market_cap: 1000,
  price_change_percentage_24h_in_currency: -1,
  price_change_percentage_7d_in_currency: 2,
  last_updated: lastUpdated,
});

function sources(coingecko: unknown, saucer: unknown = { id: "0.0.1456986", priceUsd: 0.0502 }) {
  let calls = 0;
  const fetchImpl = ((input: string | URL | Request) => {
    const url = input instanceof Request ? input.url : input.toString();
    if (url.includes("coingecko")) {
      calls++;
      return Promise.resolve(Response.json(coingecko));
    }
    return Promise.resolve(Response.json(saucer));
  }) as typeof fetch;
  return { s: new MarketSources({ fetchImpl, now: () => NOW }), calls: () => calls };
}

describe("MarketSources", () => {
  it("builds a snapshot with provenance and cross-source spread, and caches CoinGecko", async () => {
    const { s, calls } = sources([market("hedera-hashgraph")]);
    const snap = await s.snapshot("HBAR");
    expect(snap.crossSourceSpreadBps).toBe(40);
    expect(snap.coingecko.sourceUrl).toContain("coingecko.com");
    expect(validateSnapshot(snap, "HBAR", NOW)).toMatchObject({ ok: true });
    await s.snapshot("HBAR");
    expect(calls()).toBe(1);
  });
  it("fails closed on a stale upstream quote", async () => {
    const { s } = sources([market("hedera-hashgraph", "2026-12-04T08:00:00.000Z")]);
    await expect(s.snapshot("HBAR")).rejects.toThrow(/stale/);
  });
  it("fails closed on an unexpected upstream shape", async () => {
    await expect(sources({ nope: 1 }).s.snapshot("HBAR")).rejects.toThrow(DataSourceError);
    await expect(
      sources([market("hedera-hashgraph")], { id: "0.0.1", priceUsd: 1 }).s.snapshot("HBAR"),
    ).rejects.toThrow(DataSourceError);
  });
  it("fails closed when the asset is missing upstream", async () => {
    await expect(sources([]).s.snapshot("HBAR")).rejects.toThrow(/no market/);
  });
});

describe("validateSnapshot", () => {
  it("rejects a snapshot for a different asset or with foreign sources", async () => {
    const snap = await sources([market("hedera-hashgraph")]).s.snapshot("HBAR");
    expect(validateSnapshot(snap, "SAUCE", NOW)).toMatchObject({ ok: false });
    expect(
      validateSnapshot(
        { ...snap, saucerswap: { ...snap.saucerswap, tokenId: "0.0.5" } },
        "HBAR",
        NOW,
      ),
    ).toMatchObject({ ok: false, reason: "snapshot sources do not match the asset" });
    expect(validateSnapshot({ ...snap, extra: 1 }, "HBAR", NOW)).toMatchObject({ ok: false });
  });
  it("rejects stale data at the buyer too", async () => {
    const snap = await sources([market("hedera-hashgraph")]).s.snapshot("HBAR");
    expect(validateSnapshot(snap, "HBAR", NOW + 3_600_000)).toMatchObject({
      ok: false,
      reason: "snapshot is stale",
    });
  });
});
