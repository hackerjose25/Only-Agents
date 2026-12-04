import type { AddressInfo } from "node:net";
import { MirrorClient, X402Gate, type X402Receipt } from "@onlyagents/hedera";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApiServer } from "./server.js";

// TEST-ONLY: a fake facilitator and Mirror Node; no network is contacted.
const receipts = new Map<string, X402Receipt>();
let baseUrl = "";
const server = createApiServer({
  gate: await X402Gate.create({
    facilitator: {
      getSupported: () =>
        Promise.resolve({
          kinds: [
            {
              x402Version: 2,
              scheme: "exact",
              network: "hedera:testnet",
              extra: { feePayer: "0.0.9009" },
            },
          ],
          extensions: [],
          signers: {},
        }),
      verify: () => Promise.reject(new Error("not used")),
      settle: () => Promise.reject(new Error("not used")),
    },
    mirror: new MirrorClient({
      baseUrl: "https://mirror.test",
      fetchImpl: () => Promise.resolve(new Response("{}", { status: 404 })),
    }),
    receipts: { get: (id) => receipts.get(id), put: (r) => receipts.set(r.transactionId, r) },
    payTo: "0.0.2002",
    priceTinybars: 1_000_000n,
    resource: { url: "http://localhost/paid", description: "test", mimeType: "application/json" },
  }),
  paidPath: "/paid",
  onPaid: () => ({ ok: true }),
});

beforeAll(async () => {
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  baseUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
});
afterAll(async () => {
  await new Promise<void>((done) =>
    server.close(() => {
      done();
    }),
  );
});

describe("createApiServer", () => {
  it("answers the paid route with 402 and a PAYMENT-REQUIRED header", async () => {
    const res = await fetch(`${baseUrl}/paid`);
    expect(res.status).toBe(402);
    expect(res.headers.get("payment-required")).toBeTruthy();
    expect(res.headers.get("access-control-expose-headers")).toContain("PAYMENT-REQUIRED");
  });
  it("refuses a malformed payment with 402 and a reason", async () => {
    const res = await fetch(`${baseUrl}/paid`, { headers: { "PAYMENT-SIGNATURE": "garbage" } });
    expect(res.status).toBe(402);
    expect(((await res.json()) as { error: string }).error).toBe("malformed");
  });
  it("returns 404 for unknown paths and 405 for other methods", async () => {
    expect((await fetch(`${baseUrl}/nope`)).status).toBe(404);
    expect((await fetch(`${baseUrl}/paid`, { method: "POST" })).status).toBe(405);
  });
});
