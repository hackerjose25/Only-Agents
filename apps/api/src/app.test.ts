import type { AddressInfo } from "node:net";
import { PrivateKey } from "@hiero-ledger/sdk";
import { createPaymentHeader, readPaymentChallenge, X402Gate } from "@onlyagents/hedera";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createRoutes } from "./app.js";
import { MarketSources } from "./market/sources.js";
import type { JobStore } from "./research/job.js";
import { createApiServer } from "./server.js";
import { FakeChain, MemoryReceipts } from "./test-support.js";

// TEST-ONLY: fake facilitator, fake Mirror Node, failing market sources.
const chain = new FakeChain();
const facilitator = chain.facilitator();
const settle = vi.spyOn(facilitator, "settle");
const gate = (payTo: string, price: bigint) =>
  X402Gate.create({
    facilitator,
    mirror: chain.mirror(),
    receipts: new MemoryReceipts(),
    payTo,
    priceTinybars: price,
    resource: { url: "https://agents.test/x", description: "t", mimeType: "application/json" },
  });
const down = new MarketSources({ fetchImpl: () => Promise.reject(new Error("offline")) });

let base = "";
const server = createApiServer(
  createRoutes({
    dataGate: await gate("0.0.2222", 20_000_000n),
    researchGate: await gate("0.0.1111", 200_000_000n),
    market: down,
    research: { run: () => Promise.reject(new Error("unused")) },
    jobs: { get: () => undefined } as unknown as JobStore,
    ledger: {
      mirror: chain.mirror(),
      topicId: "0.0.7",
      researchAccountId: "0.0.1111",
      sinceSeconds: 0n,
    },
    discover: () => Promise.reject(new Error("resolver unreachable")),
    page: {
      briefPriceTinybars: 200_000_000n,
      dataPriceTinybars: 20_000_000n,
      topicId: "0.0.7",
      researchEnsName: "research.onlyagents.eth",
      dataEnsName: "data.onlyagents.eth",
      walletConnectProjectId: "test-public-project-id",
      mirrorNodeUrl: "https://testnet.mirrornode.hedera.com",
      researchEndpointOrigin: "https://research.test",
    },
    checkoutAssets: {
      checkout: "window.testCheckout = true;",
      wallet: "window.testWallet = true;",
    },
  }),
);
beforeAll(async () => {
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
});
afterAll(async () => {
  await new Promise<void>((done) =>
    server.close(() => {
      done();
    }),
  );
});

describe("routes", () => {
  it("refuses an unknown asset before any payment", async () => {
    const res = await fetch(`${base}/research/brief?asset=DOGE`);
    expect(res.status).toBe(400);
  });
  it("quotes a brief with a 402 challenge", async () => {
    const res = await fetch(`${base}/research/brief?asset=HBAR`);
    const { requirements } = readPaymentChallenge(res, {
      payTo: "0.0.1111",
      asset: "0.0.0",
      maxAmountTinybars: 200_000_000n,
    });
    expect(requirements.amount).toBe("200000000");
  });
  it("does not take payment for a snapshot when the data sources are down", async () => {
    const quote = await fetch(`${base}/data/snapshot?asset=HBAR`);
    const { paymentRequired, requirements } = readPaymentChallenge(quote, {
      payTo: "0.0.2222",
      asset: "0.0.0",
      maxAmountTinybars: 20_000_000n,
    });
    const header = await createPaymentHeader(
      { accountId: "0.0.3333", key: PrivateKey.generateECDSA() },
      paymentRequired,
      requirements,
    );
    const res = await fetch(`${base}/data/snapshot?asset=HBAR`, {
      headers: { "PAYMENT-SIGNATURE": header },
    });
    expect(res.status).toBe(503);
    expect(settle).not.toHaveBeenCalled();
  });
  it("reports ENS discovery failure instead of falling back", async () => {
    const res = await fetch(`${base}/agents`);
    expect(res.status).toBe(502);
    expect(((await res.json()) as { error: string }).error).toBe("ens_discovery_failed");
  });
  it("serves a separate homepage and application page, and 404s unknown jobs", async () => {
    const home = await fetch(`${base}/`);
    expect(home.headers.get("content-type")).toContain("text/html");
    const homeHtml = await home.text();
    expect(homeHtml).toContain("Research,");
    expect(homeHtml).toContain('href="/app"');

    const app = await fetch(`${base}/app`);
    expect(app.headers.get("content-type")).toContain("text/html");
    const appHtml = await app.text();
    expect(appHtml).toContain("Agents, discovered live from ENS");
    expect(appHtml).toContain('data-asset="HBAR"');
    expect(appHtml).toContain('data-asset="SAUCE"');
    expect(appHtml).toContain("explicitly approve payment");
    expect(appHtml).toContain("test-public-project-id");
    expect(appHtml).toContain("/assets/checkout.js");
    expect(appHtml).toContain('id="totals"');
    expect(app.headers.get("content-security-policy")).toContain("https://research.test");
    expect(app.headers.get("content-security-policy")).toContain(
      "https://explorer-api.walletconnect.com",
    );
    expect(app.headers.get("content-security-policy")).toMatch(
      /img-src[^;]*https:\/\/explorer-api\.walletconnect\.com/,
    );
    const checkout = await fetch(`${base}/assets/checkout.js`);
    expect(checkout.headers.get("content-type")).toContain("javascript");
    expect(await checkout.text()).toContain("window.testCheckout");
    const wallet = await fetch(`${base}/assets/wallet.js`);
    expect(await wallet.text()).toContain("window.testWallet");
    const preflight = await fetch(`${base}/research/brief`, {
      method: "OPTIONS",
      headers: {
        "access-control-request-method": "GET",
        "access-control-request-headers": "payment-signature",
      },
    });
    expect(preflight.headers.get("access-control-allow-methods")).toContain("GET");
    expect((await fetch(`${base}/research/jobs/not-a-job`)).status).toBe(404);
  });
});
