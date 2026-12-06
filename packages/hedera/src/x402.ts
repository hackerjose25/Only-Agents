import { Transaction, TransferTransaction } from "@hiero-ledger/sdk";
import {
  decodePaymentSignatureHeader,
  encodePaymentRequiredHeader,
  encodePaymentResponseHeader,
} from "@x402/core/http";
import { x402ResourceServer, type FacilitatorClient } from "@x402/core/server";
import type { PaymentPayload, PaymentRequired, PaymentRequirements } from "@x402/core/types";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import { z } from "zod";
import { JsonRecordFile } from "./json-file.js";
import { MirrorNodeError, verifyHbarTransfer, type MirrorClient } from "./mirror.js";

/**
 * x402 payment gate for one paid resource, native HBAR on Hedera testnet.
 *
 * The facilitator (https://docs.x402.org) verifies the buyer's partially signed
 * transfer, co-signs it as fee payer and submits it. Its answer is not trusted on
 * its own: the resource is released only after the Mirror Node shows the exact
 * transaction succeeded with the exact amount reaching `payTo`.
 *
 * Every payment unlocks the resource at most once. Its transaction ID is recorded
 * before the facilitator is called; a second request with the same transaction is
 * refused, apart from re-checking a payment whose settlement was still pending.
 */

export const X402_NETWORK = "hedera:testnet" as const;
export const HBAR_ASSET = "0.0.0" as const;
/** Allowance for clock differences between the buyer and this server. */
const CLOCK_SKEW_MS = 10_000;
/** A transaction this close to expiry may not reach consensus in time. */
const EXPIRY_MARGIN_MS = 15_000;

const entityId = z.string().regex(/^\d+\.\d+\.\d+$/);

export const x402ReceiptSchema = z.strictObject({
  transactionId: z.string().regex(/^\d+\.\d+\.\d+@\d+\.\d+$/),
  state: z.enum(["PENDING", "CONFIRMED", "FAILED"]),
  payer: entityId,
  payTo: entityId,
  amountTinybars: z.string().regex(/^\d+$/),
  resource: z.string().max(500),
  /** After this the network can no longer accept the transaction. */
  expiresAtMs: z.number().int().positive(),
  consensusTimestamp: z.string().optional(),
  failureReason: z.string().max(300).optional(),
  updatedAt: z.iso.datetime(),
});
export type X402Receipt = z.infer<typeof x402ReceiptSchema>;

/** Local record of payments seen by the gate. Replay protection, not proof of payment. */
export interface X402ReceiptStore {
  get(transactionId: string): X402Receipt | undefined;
  put(receipt: X402Receipt): void;
}

export class FileX402ReceiptStore implements X402ReceiptStore {
  private readonly file: JsonRecordFile<X402Receipt>;

  constructor(path: string) {
    this.file = new JsonRecordFile(path, x402ReceiptSchema, "x402 receipt store");
  }

  get(transactionId: string): X402Receipt | undefined {
    return this.file.get(transactionId);
  }

  put(receipt: X402Receipt): void {
    this.file.put(receipt.transactionId, receipt);
  }
}

export type X402RejectReason =
  | "malformed"
  | "requirements_mismatch"
  | "wrong_transaction"
  | "expired"
  | "replayed"
  | "verify_failed"
  | "settle_failed"
  | "settlement_pending"
  | "not_confirmed";

export interface X402PaidReceipt {
  readonly transactionId: string;
  readonly payer: string;
  readonly payTo: string;
  readonly amountTinybars: bigint;
  readonly consensusTimestamp: string;
}

export type X402GateOutcome =
  | {
      readonly kind: "payment-required";
      readonly status: 402;
      readonly headers: Readonly<Record<string, string>>;
      readonly body: PaymentRequired;
    }
  | {
      readonly kind: "rejected";
      readonly status: 402;
      readonly reason: X402RejectReason;
      readonly detail: string;
      readonly headers: Readonly<Record<string, string>>;
      readonly body: PaymentRequired;
    }
  | {
      readonly kind: "unavailable";
      readonly status: 503;
      readonly detail: string;
    }
  | {
      readonly kind: "paid";
      readonly status: 200;
      readonly receipt: X402PaidReceipt;
      readonly headers: Readonly<Record<string, string>>;
    };

export interface X402GateOptions {
  readonly facilitator: FacilitatorClient;
  readonly mirror: MirrorClient;
  readonly receipts: X402ReceiptStore;
  readonly payTo: string;
  readonly priceTinybars: bigint;
  readonly resource: {
    readonly url: string;
    readonly description: string;
    readonly mimeType: string;
  };
  readonly maxTimeoutSeconds?: number;
  readonly now?: () => number;
  /** Mirror Node polling after a successful settle (default 15 × 2 s). */
  readonly mirrorWait?: { readonly attempts: number; readonly intervalMs: number };
}

interface InspectedPayment {
  readonly transactionId: string;
  readonly payer: string;
  readonly validStartMs: number;
  readonly expiresAtMs: number;
}

type Check<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly reason: X402RejectReason; readonly detail: string };

const fail = (reason: X402RejectReason, detail: string) => ({ ok: false, reason, detail }) as const;

/**
 * Decode the buyer's transaction and check it is exactly one native HBAR transfer
 * of `amount` from a single payer to `payTo`, with the fee payer as transaction
 * account. Done locally, before the facilitator sees it.
 */
export function inspectHbarPayment(
  transactionBase64: string,
  expected: { readonly payTo: string; readonly amountTinybars: bigint; readonly feePayer: string },
): Check<InspectedPayment> {
  let tx: Transaction;
  try {
    tx = Transaction.fromBytes(Buffer.from(transactionBase64, "base64"));
  } catch {
    return fail("malformed", "transaction bytes do not decode");
  }
  if (!(tx instanceof TransferTransaction)) {
    return fail("wrong_transaction", "not a transfer transaction");
  }
  if (tx.tokenTransfers.size > 0 || tx.nftTransfers.size > 0) {
    return fail("wrong_transaction", "token transfers are not accepted; native HBAR only");
  }
  const id = tx.transactionId;
  const validStart = id?.validStart;
  if (!id?.accountId || !validStart) return fail("malformed", "transaction ID is missing");
  if (id.accountId.toString() !== expected.feePayer) {
    return fail("wrong_transaction", "transaction account is not the facilitator fee payer");
  }

  const net = new Map<string, bigint>();
  for (const [account, hbar] of tx.hbarTransfers) {
    const key = account.toString();
    net.set(key, (net.get(key) ?? 0n) + BigInt(hbar.toTinybars().toString()));
  }
  const nonZero = [...net].filter(([, amount]) => amount !== 0n);
  const payers = nonZero.filter(([, amount]) => amount < 0n);
  if (net.get(expected.payTo) !== expected.amountTinybars) {
    return fail("wrong_transaction", "payTo does not receive exactly the price");
  }
  if (nonZero.length !== 2 || payers.length !== 1 || payers[0]?.[1] !== -expected.amountTinybars) {
    return fail("wrong_transaction", "transfer must move the price from one payer to payTo only");
  }
  const payer = payers[0][0];
  if (payer === expected.feePayer) {
    return fail("wrong_transaction", "the fee payer cannot be the payer");
  }

  const validStartMs = validStart.toDate().getTime();
  return {
    ok: true,
    value: {
      transactionId: id.toString(),
      payer,
      validStartMs,
      expiresAtMs: validStartMs + tx.transactionValidDuration * 1000,
    },
  };
}

export class X402Gate {
  private constructor(
    private readonly options: X402GateOptions,
    private readonly server: x402ResourceServer,
    /** Built once at startup from the facilitator's live `/supported` answer. */
    readonly requirements: PaymentRequirements,
    private readonly feePayer: string,
  ) {}

  /**
   * Fetch the facilitator's `/supported` kinds and build the payment requirements.
   * Fails closed if the facilitator does not offer `exact` on `hedera:testnet`.
   */
  static async create(options: X402GateOptions): Promise<X402Gate> {
    if (options.priceTinybars <= 0n) throw new Error("x402 price must be positive");
    if (!entityId.safeParse(options.payTo).success)
      throw new Error("payTo must be a Hedera account ID");
    const server = new x402ResourceServer(options.facilitator).register(
      X402_NETWORK,
      new ExactHederaScheme(),
    );
    await server.initialize();
    if (!server.getSupportedKind(2, X402_NETWORK, "exact")) {
      throw new Error(`Facilitator does not support x402 v2 exact on ${X402_NETWORK}`);
    }
    const built = await server.buildPaymentRequirements({
      scheme: "exact",
      network: X402_NETWORK,
      payTo: options.payTo,
      price: { asset: HBAR_ASSET, amount: options.priceTinybars.toString() },
      maxTimeoutSeconds: options.maxTimeoutSeconds ?? 120,
    });
    const requirements = built[0];
    const feePayer = requirements?.extra["feePayer"];
    if (
      built.length !== 1 ||
      !requirements ||
      requirements.asset !== HBAR_ASSET ||
      requirements.payTo !== options.payTo ||
      requirements.amount !== options.priceTinybars.toString() ||
      typeof feePayer !== "string" ||
      !entityId.safeParse(feePayer).success
    ) {
      throw new Error("Facilitator produced unexpected payment requirements");
    }
    return new X402Gate(options, server, requirements, feePayer);
  }

  private now(): number {
    return (this.options.now ?? Date.now)();
  }

  private async challenge(): Promise<PaymentRequired> {
    return this.server.createPaymentRequiredResponse([this.requirements], this.options.resource);
  }

  private async reject(reason: X402RejectReason, detail: string): Promise<X402GateOutcome> {
    const body = await this.challenge();
    return {
      kind: "rejected",
      status: 402,
      reason,
      detail,
      headers: { "PAYMENT-REQUIRED": encodePaymentRequiredHeader({ ...body, error: reason }) },
      body: { ...body, error: reason },
    };
  }

  private record(receipt: X402Receipt, update: Partial<X402Receipt>): X402Receipt {
    const next = { ...receipt, ...update, updatedAt: new Date(this.now()).toISOString() };
    this.options.receipts.put(next);
    return next;
  }

  /** Handle one request for the paid resource. `paymentHeader` is `PAYMENT-SIGNATURE`. */
  async handle(paymentHeader: string | undefined): Promise<X402GateOutcome> {
    if (paymentHeader === undefined || paymentHeader === "") {
      const body = await this.challenge();
      return {
        kind: "payment-required",
        status: 402,
        headers: { "PAYMENT-REQUIRED": encodePaymentRequiredHeader(body) },
        body,
      };
    }

    let payload: PaymentPayload;
    try {
      payload = decodePaymentSignatureHeader(paymentHeader);
    } catch {
      return this.reject("malformed", "payment header does not decode");
    }
    if (payload.x402Version !== 2)
      return this.reject("malformed", "only x402 version 2 is accepted");
    const matched = this.server.findMatchingRequirements([this.requirements], payload);
    if (!matched) {
      return this.reject(
        "requirements_mismatch",
        "payment does not match the offered requirements",
      );
    }
    const transaction = payload.payload["transaction"];
    if (typeof transaction !== "string" || transaction === "") {
      return this.reject("malformed", "payload has no transaction");
    }

    const inspected = inspectHbarPayment(transaction, {
      payTo: this.options.payTo,
      amountTinybars: this.options.priceTinybars,
      feePayer: this.feePayer,
    });
    if (!inspected.ok) return this.reject(inspected.reason, inspected.detail);
    const payment = inspected.value;

    const existing = this.options.receipts.get(payment.transactionId);
    if (existing?.state === "PENDING") return this.reconcile(existing);
    if (existing) return this.reject("replayed", `payment already ${existing.state.toLowerCase()}`);

    const now = this.now();
    const maxAgeMs = this.requirements.maxTimeoutSeconds * 1000;
    if (payment.validStartMs > now + CLOCK_SKEW_MS) {
      return this.reject("expired", "transaction valid start is in the future");
    }
    if (payment.expiresAtMs <= now + EXPIRY_MARGIN_MS || payment.validStartMs < now - maxAgeMs) {
      return this.reject("expired", "transaction validity window has passed");
    }

    // Recorded before any await, so a concurrent duplicate is refused as a replay.
    let receipt = this.record(
      {
        transactionId: payment.transactionId,
        state: "PENDING",
        payer: payment.payer,
        payTo: this.options.payTo,
        amountTinybars: this.options.priceTinybars.toString(),
        resource: this.options.resource.url,
        expiresAtMs: payment.expiresAtMs,
        updatedAt: new Date(now).toISOString(),
      },
      {},
    );

    try {
      const verified = await this.server.verifyPayment(payload, matched);
      if (!verified.isValid) {
        const verificationDetail = [verified.invalidReason ?? "invalid", verified.invalidMessage]
          .filter((part): part is string => typeof part === "string" && part.length > 0)
          .join(": ")
          .slice(0, 300);
        // Without the fee payer's signature the transaction cannot reach consensus.
        this.record(receipt, {
          state: "FAILED",
          failureReason: `verify: ${verificationDetail}`.slice(0, 300),
        });
        return await this.reject("verify_failed", verificationDetail);
      }
    } catch (error) {
      this.record(receipt, { state: "FAILED", failureReason: "verify: facilitator unavailable" });
      return {
        kind: "unavailable",
        status: 503,
        detail: `facilitator verify failed: ${errorText(error)}`,
      };
    }

    let settledByFacilitator = false;
    let settleDetail = "";
    try {
      const settled = await this.server.settlePayment(payload, matched);
      settledByFacilitator = settled.success && settled.transaction === payment.transactionId;
      if (!settledByFacilitator) {
        settleDetail = settled.success
          ? "facilitator reported a different transaction"
          : (settled.errorReason ?? "facilitator settle failed");
      }
    } catch (error) {
      // The transaction may still have reached consensus; the Mirror Node decides below.
      settleDetail = `facilitator settle threw: ${errorText(error)}`;
    }
    receipt = this.record(
      receipt,
      settleDetail ? { failureReason: settleDetail.slice(0, 300) } : {},
    );
    const wait = settledByFacilitator
      ? this.options.mirrorWait
      : { attempts: 3, intervalMs: this.options.mirrorWait?.intervalMs ?? 2_000 };
    return this.confirm(receipt, wait);
  }

  /** Re-check a payment left PENDING (for example after a settle timeout). */
  private async reconcile(receipt: X402Receipt): Promise<X402GateOutcome> {
    return this.confirm(receipt, { attempts: 1, intervalMs: 0 });
  }

  /** Independent check on the Mirror Node: the only basis for releasing the resource. */
  private async confirm(
    receipt: X402Receipt,
    wait: { readonly attempts: number; readonly intervalMs: number } | undefined,
  ): Promise<X402GateOutcome> {
    const mirror = this.options.mirror;
    let tx;
    try {
      tx = await mirror.waitFor(() => mirror.getTransaction(receipt.transactionId), wait);
    } catch (error) {
      if (!(error instanceof MirrorNodeError) || error.status !== undefined) {
        return {
          kind: "unavailable",
          status: 503,
          detail: `Mirror Node check failed: ${errorText(error)}`,
        };
      }
      if (this.now() > receipt.expiresAtMs + 60_000) {
        this.record(receipt, { state: "FAILED", failureReason: "not on Mirror Node after expiry" });
        return this.reject(
          "settle_failed",
          receipt.failureReason ?? "payment never reached consensus",
        );
      }
      return this.reject(
        "settlement_pending",
        "payment not yet visible on the Mirror Node; retry the same payment",
      );
    }

    const check = verifyHbarTransfer(tx, {
      from: receipt.payer,
      to: receipt.payTo,
      amountTinybars: BigInt(receipt.amountTinybars),
    });
    if (!check.ok) {
      this.record(receipt, { state: "FAILED", failureReason: `mirror: ${check.reason}` });
      return this.reject("not_confirmed", check.reason);
    }
    // A concurrent request for the same payment may have confirmed it meanwhile; it unlocks once.
    if (this.options.receipts.get(receipt.transactionId)?.state === "CONFIRMED") {
      return this.reject("replayed", "payment already confirmed");
    }
    const confirmed = this.record(receipt, {
      state: "CONFIRMED",
      consensusTimestamp: tx.consensus_timestamp,
    });
    return {
      kind: "paid",
      status: 200,
      receipt: {
        transactionId: confirmed.transactionId,
        payer: confirmed.payer,
        payTo: confirmed.payTo,
        amountTinybars: BigInt(confirmed.amountTinybars),
        consensusTimestamp: tx.consensus_timestamp,
      },
      headers: {
        "PAYMENT-RESPONSE": encodePaymentResponseHeader({
          success: true,
          transaction: confirmed.transactionId,
          network: X402_NETWORK,
          payer: confirmed.payer,
        }),
      },
    };
  }
}

function errorText(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 200);
}
