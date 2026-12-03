import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Client } from "@hiero-ledger/sdk";
import { afterEach, describe, expect, it } from "vitest";
import { FileJournal, type PaymentJournal, type PaymentRecord } from "./journal.js";
import { MirrorClient, type MirrorTransaction } from "./mirror.js";
import { payHbar, PaymentError } from "./operations.js";
import { SpendPolicyError, type SpendPolicy } from "./policy.js";
import { classifySettlement } from "./settlement.js";

// Test-only fixtures: account IDs, transaction IDs and amounts are not real.
const EXPIRES = 1_700_000_120_000;
const record = (overrides: Partial<PaymentRecord> = {}): PaymentRecord => ({
  key: "test-key",
  state: "PENDING",
  from: "0.0.1001",
  to: "0.0.2002",
  amountTinybars: "100",
  memo: "test",
  transactionId: "0.0.1001@1700000000.000000001",
  expiresAtMs: EXPIRES,
  attempt: 1,
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...overrides,
});
const settledTx: MirrorTransaction = {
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
};
const policy: SpendPolicy = {
  perRequestCapTinybars: 50n,
  dailyCapTinybars: 1_000n,
  minRetainedBalanceTinybars: 0n,
  allowedDestinations: new Set(["0.0.2002"]),
};
const payment = {
  idempotencyKey: "test-key",
  from: "0.0.1001",
  to: "0.0.2002",
  amountTinybars: 100n,
  spentTodayTinybars: 0n,
  memo: "test",
};
/** A client that fails the test if anything tries to submit a transaction. */
// eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- deliberate stand-in that throws on any use
const noSubmitClient: Client = new Proxy(
  {},
  {
    get() {
      throw new Error("test: a transaction was submitted");
    },
  },
) as Client;

class MemoryJournal implements PaymentJournal {
  readonly records = new Map<string, PaymentRecord>();
  get(key: string) {
    return this.records.get(key);
  }
  put(r: PaymentRecord) {
    this.records.set(r.key, r);
  }
}

/** Mirror Node fake: the transaction lookup returns `tx`; the account has a balance. */
const mirrorWith = (tx: MirrorTransaction | undefined) =>
  new MirrorClient({
    baseUrl: "https://mirror.test",
    fetchImpl: (input) => {
      const url = typeof input === "string" ? input : "";
      if (url.includes("/transactions/")) {
        return Promise.resolve(
          tx
            ? new Response(JSON.stringify({ transactions: [tx] }))
            : new Response("{}", { status: 404 }),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            account: "0.0.1001",
            deleted: false,
            balance: { balance: 10_000, timestamp: null },
            key: null,
          }),
        ),
      );
    },
  });
const fastOptions = { now: () => EXPIRES + 61_000, sleep: () => Promise.resolve() };

describe("classifySettlement", () => {
  it("is CONFIRMED when the Mirror Node shows the expected transfer", () => {
    expect(classifySettlement(settledTx, record(), 0).status).toBe("CONFIRMED");
  });
  it("is FAILED when the transaction moved a different amount", () => {
    expect(classifySettlement(settledTx, record({ amountTinybars: "99" }), 0).status).toBe(
      "FAILED",
    );
  });
  it("is PENDING while the transaction could still reach consensus", () => {
    expect(classifySettlement(undefined, record(), EXPIRES + 59_000).status).toBe("PENDING");
  });
  it("is EXPIRED only after the validity window plus grace", () => {
    expect(classifySettlement(undefined, record(), EXPIRES + 61_000).status).toBe("EXPIRED");
  });
});

describe("payHbar idempotency", () => {
  it("returns a CONFIRMED payment without submitting again", async () => {
    const journal = new MemoryJournal();
    journal.put(
      record({ state: "CONFIRMED", consensusTimestamp: "1700000001.1", chargedFeeTinybars: "5" }),
    );
    const result = await payHbar(noSubmitClient, mirrorWith(undefined), policy, journal, payment);
    expect(result.transactionId).toBe("0.0.1001@1700000000.000000001");
  });

  it("after a crash, confirms a PENDING payment that did land instead of paying again", async () => {
    const journal = new MemoryJournal();
    journal.put(record());
    const result = await payHbar(noSubmitClient, mirrorWith(settledTx), policy, journal, payment);
    expect(result.chargedFeeTinybars).toBe(5n);
    expect(journal.get("test-key")?.state).toBe("CONFIRMED");
  });

  it("allows a new attempt only once a PENDING payment has EXPIRED", async () => {
    const journal = new MemoryJournal();
    journal.put(record());
    // The spend policy (cap 50) stops the new attempt before submission.
    await expect(
      payHbar(noSubmitClient, mirrorWith(undefined), policy, journal, payment, fastOptions),
    ).rejects.toThrow(SpendPolicyError);
    expect(journal.get("test-key")?.state).toBe("EXPIRED");
  });

  it("refuses to reuse a key for a different payment", async () => {
    const journal = new MemoryJournal();
    journal.put(record({ amountTinybars: "7" }));
    await expect(
      payHbar(noSubmitClient, mirrorWith(undefined), policy, journal, payment),
    ).rejects.toThrow(PaymentError);
  });

  it("does not retry a FAILED payment under the same key", async () => {
    const journal = new MemoryJournal();
    journal.put(record({ state: "FAILED", failureReason: "result is INSUFFICIENT_PAYER_BALANCE" }));
    await expect(
      payHbar(noSubmitClient, mirrorWith(undefined), policy, journal, payment),
    ).rejects.toThrow(/use a new key/);
  });
});

describe("FileJournal", () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it("round-trips records", () => {
    dir = mkdtempSync(join(tmpdir(), "onlyagents-journal-test-"));
    const journal = new FileJournal(join(dir, "payments.json"));
    journal.put(record());
    expect(new FileJournal(join(dir, "payments.json")).get("test-key")).toEqual(record());
  });

  it("fails closed on a corrupt file", () => {
    dir = mkdtempSync(join(tmpdir(), "onlyagents-journal-test-"));
    const path = join(dir, "payments.json");
    writeFileSync(path, JSON.stringify({ "test-key": { state: "CONFIRMED" } }));
    expect(() => new FileJournal(path).get("test-key")).toThrow(/invalid/);
  });
});
