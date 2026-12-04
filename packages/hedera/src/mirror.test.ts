import { describe, expect, it } from "vitest";
import {
  MirrorClient,
  MirrorNodeError,
  toMirrorTransactionId,
  verifyHbarTransfer,
  type MirrorTransaction,
} from "./mirror.js";

// Test-only fixtures shaped like Mirror Node responses; not real transactions.
const transfer = (overrides: Partial<MirrorTransaction> = {}): MirrorTransaction => ({
  transaction_id: "0.0.1001-1700000000-000000001",
  consensus_timestamp: "1700000001.000000001",
  name: "CRYPTOTRANSFER",
  result: "SUCCESS",
  charged_tx_fee: 5,
  transfers: [
    { account: "0.0.1001", amount: -105 },
    { account: "0.0.2002", amount: 100 },
    { account: "0.0.3", amount: 5 },
  ],
  ...overrides,
});
const expected = { from: "0.0.1001", to: "0.0.2002", amountTinybars: 100n };

describe("toMirrorTransactionId", () => {
  it("converts SDK form to Mirror Node form and pads nanoseconds", () => {
    expect(toMirrorTransactionId("0.0.1001@1700000000.42")).toBe("0.0.1001-1700000000-000000042");
  });
  it("rejects anything else", () => {
    expect(() => toMirrorTransactionId("0.0.1001-1700000000-1")).toThrow(MirrorNodeError);
  });
});

describe("verifyHbarTransfer", () => {
  it("confirms a successful transfer of the exact amount", () => {
    expect(verifyHbarTransfer(transfer(), expected)).toEqual({ ok: true });
  });
  it("rejects a failed transaction", () => {
    expect(
      verifyHbarTransfer(transfer({ result: "INSUFFICIENT_PAYER_BALANCE" }), expected).ok,
    ).toBe(false);
  });
  it("rejects a different amount", () => {
    expect(verifyHbarTransfer(transfer(), { ...expected, amountTinybars: 99n }).ok).toBe(false);
  });
  it("rejects a different destination", () => {
    expect(verifyHbarTransfer(transfer(), { ...expected, to: "0.0.4004" }).ok).toBe(false);
  });
  it("rejects a non-transfer transaction", () => {
    expect(verifyHbarTransfer(transfer({ name: "CONSENSUSSUBMITMESSAGE" }), expected).ok).toBe(
      false,
    );
  });
});

describe("MirrorClient", () => {
  const client = (body: unknown, status = 200) =>
    new MirrorClient({
      baseUrl: "https://mirror.test/",
      fetchImpl: () => Promise.resolve(new Response(JSON.stringify(body), { status })),
    });

  it("returns undefined for 404", async () => {
    await expect(client({}, 404).getAccount("0.0.1")).resolves.toBeUndefined();
  });
  it("fails closed on server errors", async () => {
    await expect(client({}, 503).getAccount("0.0.1")).rejects.toThrow(MirrorNodeError);
  });
  it("fails closed on an unexpected response shape", async () => {
    await expect(client({ nope: true }).getAccount("0.0.1")).rejects.toThrow(/unexpected shape/);
  });
  it("counts x402 payments whose fee the facilitator paid", async () => {
    const body = {
      transactions: [
        transfer({
          transaction_id: "0.0.9009-1700000000-000000003",
          transfers: [
            { account: "0.0.1001", amount: -100 },
            { account: "0.0.2002", amount: 100 },
            { account: "0.0.9009", amount: -5 },
            { account: "0.0.3", amount: 5 },
          ],
        }),
      ],
      links: { next: null },
    };
    await expect(client(body).getOutgoingTinybarsSince("0.0.1001", 0n)).resolves.toBe(100n);
  });
  it("sums only outgoing transfers, excluding fees", async () => {
    const body = {
      transactions: [
        transfer(),
        transfer({
          transaction_id: "0.0.7777-1700000000-000000002",
          transfers: [
            { account: "0.0.7777", amount: -505 },
            { account: "0.0.1001", amount: 500 },
          ],
        }),
      ],
      links: { next: null },
    };
    await expect(client(body).getOutgoingTinybarsSince("0.0.1001", 0n)).resolves.toBe(100n);
  });
});
