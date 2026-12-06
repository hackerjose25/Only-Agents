import {
  AccountId,
  Hbar,
  PrivateKey,
  Timestamp,
  TransactionId,
  TransferTransaction,
  Client,
} from "@hiero-ledger/sdk";
import { encodePaymentSignatureHeader } from "@x402/core/http";
import type { FacilitatorClient } from "@x402/core/server";
import type {
  PaymentPayload,
  PaymentRequirements,
  SettleResponse,
  SupportedResponse,
  VerifyResponse,
} from "@x402/core/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MirrorClient, toMirrorTransactionId } from "./mirror.js";
import { X402Gate, type X402Receipt, type X402ReceiptStore } from "./x402.js";
import { createPaymentHeader, readPaymentChallenge, X402ClientError } from "./x402-client.js";

// TEST-ONLY fixtures: random keys and made-up account IDs. Nothing here touches a network.
const PAYER = "0.0.5005";
const PAY_TO = "0.0.2002";
const FEE_PAYER = "0.0.9009";
const PRICE = 1_000_000n;
const payerKey = PrivateKey.generateECDSA();
const resource = {
  url: "http://localhost/test",
  description: "test",
  mimeType: "application/json",
};

class MemoryReceipts implements X402ReceiptStore {
  readonly map = new Map<string, X402Receipt>();
  get(id: string) {
    return this.map.get(id);
  }
  put(r: X402Receipt) {
    this.map.set(r.transactionId, r);
  }
}

const supported: SupportedResponse = {
  kinds: [
    { x402Version: 2, scheme: "exact", network: "hedera:testnet", extra: { feePayer: FEE_PAYER } },
  ],
  extensions: [],
  signers: {},
};

function fakeFacilitator(overrides: Partial<FacilitatorClient> = {}) {
  const facilitator = {
    getSupported: vi.fn(() => Promise.resolve(supported)),
    verify: vi.fn((): Promise<VerifyResponse> => Promise.resolve({ isValid: true, payer: PAYER })),
    settle: vi.fn((payload: PaymentPayload): Promise<SettleResponse> =>
      Promise.resolve({
        success: true,
        transaction: txIdOf(payload),
        network: "hedera:testnet",
        payer: PAYER,
      }),
    ),
    ...overrides,
  };
  return facilitator;
}

/** Mirror Node stand-in that knows only the transactions it is given. */
function fakeMirror(
  known: Map<string, { result: string; transfers: { account: string; amount: number }[] }>,
) {
  return new MirrorClient({
    baseUrl: "https://mirror.test",
    fetchImpl: (input) => {
      const id = decodeURIComponent(
        (input instanceof Request ? input.url : input.toString()).split("/").pop() ?? "",
      );
      const tx = known.get(id);
      if (!tx) return Promise.resolve(new Response("{}", { status: 404 }));
      return Promise.resolve(
        Response.json({
          transactions: [
            {
              transaction_id: id,
              consensus_timestamp: "1800000000.000000001",
              name: "CRYPTOTRANSFER",
              result: tx.result,
              charged_tx_fee: 1000,
              transfers: tx.transfers,
            },
          ],
        }),
      );
    },
  });
}

function txIdOf(payload: PaymentPayload): string {
  const tx = TransferTransaction.fromBytes(
    Buffer.from(String(payload.payload["transaction"]), "base64"),
  );
  return String(tx.transactionId?.toString());
}

const decode = (header: string) =>
  JSON.parse(Buffer.from(header, "base64").toString("utf8")) as PaymentPayload;

/** Build a payment header the way a real buyer does, optionally with a different signed amount or start time. */
async function paymentHeader(
  requirements: PaymentRequirements,
  opts: { signedAmount?: bigint; validStartSecondsAgo?: number } = {},
): Promise<string> {
  if (opts.validStartSecondsAgo === undefined && opts.signedAmount === undefined) {
    return createPaymentHeader(
      { accountId: PAYER, key: payerKey },
      { x402Version: 2, resource, accepts: [requirements] },
      requirements,
    );
  }
  const amount = opts.signedAmount ?? BigInt(requirements.amount);
  const start = Timestamp.fromDate(new Date(Date.now() - (opts.validStartSecondsAgo ?? 0) * 1000));
  const client = Client.forTestnet();
  try {
    const tx = new TransferTransaction()
      .addHbarTransfer(AccountId.fromString(PAYER), Hbar.fromTinybars((-amount).toString()))
      .addHbarTransfer(AccountId.fromString(PAY_TO), Hbar.fromTinybars(amount.toString()))
      .setTransactionId(TransactionId.withValidStart(AccountId.fromString(FEE_PAYER), start))
      .freezeWith(client);
    const signed = await tx.sign(payerKey);
    return encodePaymentSignatureHeader({
      x402Version: 2,
      resource,
      accepted: requirements,
      payload: { transaction: Buffer.from(signed.toBytes()).toString("base64") },
    });
  } finally {
    client.close();
  }
}

const success = (amount = PRICE) => ({
  result: "SUCCESS",
  transfers: [
    { account: PAYER, amount: -Number(amount) },
    { account: PAY_TO, amount: Number(amount) },
    { account: FEE_PAYER, amount: -1000 },
    { account: "0.0.3", amount: 1000 },
  ],
});

describe("X402Gate", () => {
  let receipts: MemoryReceipts;
  let chain: Map<string, ReturnType<typeof success>>;
  beforeEach(() => {
    receipts = new MemoryReceipts();
    chain = new Map();
  });

  const gate = (facilitator: FacilitatorClient) =>
    X402Gate.create({
      facilitator,
      mirror: fakeMirror(chain),
      receipts,
      payTo: PAY_TO,
      priceTinybars: PRICE,
      resource,
      mirrorWait: { attempts: 1, intervalMs: 0 },
    });

  /** Make the fake chain contain the transaction from this header with the given outcome. */
  const onChain = (header: string, outcome = success()) => {
    chain.set(toMirrorTransactionId(txIdOf(decode(header))), outcome);
  };

  it("answers an unpaid request with a 402 challenge for native HBAR", async () => {
    const g = await gate(fakeFacilitator());
    const out = await g.handle(undefined);
    expect(out.kind).toBe("payment-required");
    expect(out.status).toBe(402);
    expect(g.requirements).toMatchObject({
      scheme: "exact",
      network: "hedera:testnet",
      asset: "0.0.0",
      amount: "1000000",
      payTo: PAY_TO,
      extra: { feePayer: FEE_PAYER },
    });
  });

  it("refuses to start when the facilitator does not offer hedera:testnet", async () => {
    const facilitator = fakeFacilitator({
      getSupported: () => Promise.resolve({ ...supported, kinds: [] }),
    });
    await expect(gate(facilitator)).rejects.toThrow();
  });

  it("releases the resource only after the Mirror Node confirms the transfer", async () => {
    const facilitator = fakeFacilitator();
    const g = await gate(facilitator);
    const header = await paymentHeader(g.requirements);
    onChain(header);
    const out = await g.handle(header);
    expect(out.kind).toBe("paid");
    if (out.kind !== "paid") return;
    expect(out.receipt).toMatchObject({ payer: PAYER, payTo: PAY_TO, amountTinybars: PRICE });
    expect(out.headers["PAYMENT-RESPONSE"]).toBeTruthy();
    expect([...receipts.map.values()][0]?.state).toBe("CONFIRMED");
  });

  it("refuses a replayed payment without calling the facilitator again", async () => {
    const facilitator = fakeFacilitator();
    const g = await gate(facilitator);
    const header = await paymentHeader(g.requirements);
    onChain(header);
    expect((await g.handle(header)).kind).toBe("paid");
    const again = await g.handle(header);
    expect(again).toMatchObject({ kind: "rejected", reason: "replayed" });
    expect(facilitator.settle).toHaveBeenCalledTimes(1);
  });

  it("refuses an expired transaction before the facilitator sees it", async () => {
    const facilitator = fakeFacilitator();
    const g = await gate(facilitator);
    const header = await paymentHeader(g.requirements, { validStartSecondsAgo: 600 });
    expect(await g.handle(header)).toMatchObject({ kind: "rejected", reason: "expired" });
    expect(facilitator.verify).not.toHaveBeenCalled();
  });

  it("refuses a transaction that pays less than the price", async () => {
    const facilitator = fakeFacilitator();
    const g = await gate(facilitator);
    const header = await paymentHeader(g.requirements, { signedAmount: PRICE / 2n });
    expect(await g.handle(header)).toMatchObject({ kind: "rejected", reason: "wrong_transaction" });
    expect(facilitator.verify).not.toHaveBeenCalled();
  });

  it("refuses a payload that accepted different requirements", async () => {
    const g = await gate(fakeFacilitator());
    const header = await paymentHeader(g.requirements);
    const payload = decode(header);
    const tampered = encodePaymentSignatureHeader({
      ...payload,
      accepted: { ...payload.accepted, amount: "1" },
    });
    expect(await g.handle(tampered)).toMatchObject({
      kind: "rejected",
      reason: "requirements_mismatch",
    });
  });

  it("refuses garbage headers", async () => {
    const g = await gate(fakeFacilitator());
    expect(await g.handle("not-base64-json")).toMatchObject({
      kind: "rejected",
      reason: "malformed",
    });
  });

  it("stops when the facilitator rejects verification, and never settles", async () => {
    const facilitator = fakeFacilitator({
      verify: () =>
        Promise.resolve({
          isValid: false,
          invalidReason: "invalid_signature",
          invalidMessage: "payer public key did not verify transaction signature",
        }),
    });
    const g = await gate(facilitator);
    const header = await paymentHeader(g.requirements);
    expect(await g.handle(header)).toMatchObject({
      kind: "rejected",
      reason: "verify_failed",
      detail: "invalid_signature: payer public key did not verify transaction signature",
    });
    expect(facilitator.settle).not.toHaveBeenCalled();
    expect([...receipts.map.values()][0]).toMatchObject({
      state: "FAILED",
      failureReason:
        "verify: invalid_signature: payer public key did not verify transaction signature",
    });
    // The same payment cannot be retried once rejected.
    expect(await g.handle(header)).toMatchObject({ kind: "rejected", reason: "replayed" });
  });

  it("does not trust a facilitator success the Mirror Node contradicts", async () => {
    const g = await gate(fakeFacilitator());
    const header = await paymentHeader(g.requirements);
    onChain(header, success(PRICE / 2n));
    expect(await g.handle(header)).toMatchObject({ kind: "rejected", reason: "not_confirmed" });
  });

  it("trusts the Mirror Node when settle throws but the transfer reached consensus", async () => {
    const facilitator = fakeFacilitator({ settle: () => Promise.reject(new Error("timeout")) });
    const g = await gate(facilitator);
    const header = await paymentHeader(g.requirements);
    onChain(header);
    expect((await g.handle(header)).kind).toBe("paid");
  });

  it("keeps an unconfirmed payment pending and confirms it on a later retry", async () => {
    const facilitator = fakeFacilitator({ settle: () => Promise.reject(new Error("timeout")) });
    const g = await gate(facilitator);
    const header = await paymentHeader(g.requirements);
    expect(await g.handle(header)).toMatchObject({
      kind: "rejected",
      reason: "settlement_pending",
    });
    onChain(header);
    expect((await g.handle(header)).kind).toBe("paid");
    expect(await g.handle(header)).toMatchObject({ kind: "rejected", reason: "replayed" });
  });

  it("reports the facilitator as unavailable instead of guessing", async () => {
    const facilitator = fakeFacilitator({ verify: () => Promise.reject(new Error("down")) });
    const g = await gate(facilitator);
    const header = await paymentHeader(g.requirements);
    expect(await g.handle(header)).toMatchObject({ kind: "unavailable", status: 503 });
  });
});

describe("readPaymentChallenge", () => {
  const challenge = async (requirements: Partial<PaymentRequirements> = {}) => {
    const g = await X402Gate.create({
      facilitator: fakeFacilitator(),
      mirror: fakeMirror(new Map()),
      receipts: new MemoryReceipts(),
      payTo: PAY_TO,
      priceTinybars: PRICE,
      resource,
    });
    const out = await g.handle(undefined);
    if (out.kind !== "payment-required") throw new Error("unexpected");
    const body = { ...out.body, accepts: [{ ...g.requirements, ...requirements }] };
    const header = Buffer.from(JSON.stringify(body)).toString("base64");
    return new Response(JSON.stringify(body), {
      status: 402,
      headers: { "PAYMENT-REQUIRED": header },
    });
  };
  const expected = { payTo: PAY_TO, asset: "0.0.0", maxAmountTinybars: PRICE };

  it("accepts a challenge that matches the seller's ENS records and cap", async () => {
    const { requirements } = readPaymentChallenge(await challenge(), expected);
    expect(requirements.payTo).toBe(PAY_TO);
  });
  it("refuses a challenge that pays someone other than the ENS account", async () => {
    const res = await challenge({ payTo: "0.0.6666" });
    expect(() => readPaymentChallenge(res, expected)).toThrow(X402ClientError);
  });
  it("refuses a price above the buyer's cap", async () => {
    const res = await challenge({ amount: (PRICE + 1n).toString() });
    expect(() => readPaymentChallenge(res, expected)).toThrow(/spend cap/);
  });
  it("refuses a different asset", async () => {
    const res = await challenge({ asset: "0.0.429274" });
    expect(() => readPaymentChallenge(res, expected)).toThrow(X402ClientError);
  });
  it("refuses a non-402 response", () => {
    const res = new Response("{}", { status: 200 });
    expect(() => readPaymentChallenge(res, expected)).toThrow(/402/);
  });
});
