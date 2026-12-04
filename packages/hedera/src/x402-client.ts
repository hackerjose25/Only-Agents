import type { PrivateKey } from "@hiero-ledger/sdk";
import {
  decodePaymentSignatureHeader,
  decodePaymentRequiredHeader,
  decodePaymentResponseHeader,
  encodePaymentSignatureHeader,
} from "@x402/core/http";
import type {
  PaymentPayload,
  PaymentRequired,
  PaymentRequirements,
  SettleResponse,
} from "@x402/core/types";
import { createClientHederaSigner } from "@x402/hedera";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import type { PaymentJournal, PaymentRecord } from "./journal.js";
import type { MirrorClient } from "./mirror.js";
import { PaymentError } from "./operations.js";
import { checkSpend, SpendPolicyError, type SpendPolicy } from "./policy.js";
import { awaitSettlement, type SettlementOptions } from "./settlement.js";
import { HBAR_ASSET, inspectHbarPayment, X402_NETWORK } from "./x402.js";

/**
 * Buyer side of an x402 payment on Hedera testnet. The buyer never pays what a
 * server merely asks for: the challenge must name the payee, asset and network
 * the caller expects (read from the seller's live ENS records) and a price within
 * the caller's cap. Signing happens here, in deterministic code.
 */

export class X402ClientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "X402ClientError";
  }
}

export interface X402Expectation {
  /** Seller's Hedera account, from its ENS record. */
  readonly payTo: string;
  /** Asset from the seller's ENS payment preference. */
  readonly asset: string;
  readonly maxAmountTinybars: bigint;
}

/** Decode a 402 response and pick the one requirement the buyer is willing to pay. */
export function readPaymentChallenge(
  response: Response,
  expected: X402Expectation,
): {
  readonly paymentRequired: PaymentRequired;
  readonly requirements: PaymentRequirements;
} {
  if (response.status !== 402) {
    throw new X402ClientError(`Expected HTTP 402, got ${String(response.status)}`);
  }
  const header = response.headers.get("PAYMENT-REQUIRED");
  if (!header) throw new X402ClientError("402 response has no PAYMENT-REQUIRED header");
  let paymentRequired: PaymentRequired;
  try {
    paymentRequired = decodePaymentRequiredHeader(header);
  } catch {
    throw new X402ClientError("PAYMENT-REQUIRED header does not decode");
  }
  if (paymentRequired.x402Version !== 2 || !Array.isArray(paymentRequired.accepts)) {
    throw new X402ClientError("Only x402 version 2 challenges are accepted");
  }
  const requirements = paymentRequired.accepts.find(
    (r) =>
      r.scheme === "exact" &&
      r.network === X402_NETWORK &&
      r.asset === expected.asset &&
      r.payTo === expected.payTo,
  );
  if (!requirements) {
    throw new X402ClientError(
      "No offered payment matches the seller's ENS records (payTo, asset, network)",
    );
  }
  if (!/^\d+$/.test(requirements.amount)) throw new X402ClientError("Price is not an integer");
  const amount = BigInt(requirements.amount);
  if (amount <= 0n || amount > expected.maxAmountTinybars) {
    throw new X402ClientError("Price is outside the buyer's spend cap");
  }
  if (expected.asset !== HBAR_ASSET) {
    throw new X402ClientError("Only native HBAR payments are supported");
  }
  return { paymentRequired, requirements };
}

/** Sign the HBAR transfer for `requirements` and encode it as a PAYMENT-SIGNATURE header. */
export async function createPaymentHeader(
  payer: { readonly accountId: string; readonly key: PrivateKey },
  paymentRequired: PaymentRequired,
  requirements: PaymentRequirements,
): Promise<string> {
  const signer = createClientHederaSigner(payer.accountId, payer.key, { network: X402_NETWORK });
  const result = await new ExactHederaScheme(signer).createPaymentPayload(2, requirements);
  const payload: PaymentPayload = {
    x402Version: 2,
    resource: paymentRequired.resource,
    accepted: requirements,
    payload: result.payload,
  };
  return encodePaymentSignatureHeader(payload);
}

/** Decode the seller's PAYMENT-RESPONSE header, if any. It is a claim, not proof. */
export function readPaymentResponse(response: Response): SettleResponse | undefined {
  const header = response.headers.get("PAYMENT-RESPONSE");
  if (!header) return undefined;
  try {
    return decodePaymentResponseHeader(header);
  } catch {
    throw new X402ClientError("PAYMENT-RESPONSE header does not decode");
  }
}

/** `response` can be non-OK when the seller settled but failed to deliver: check it. */
export interface PaidX402Response {
  readonly response: Response;
  readonly transactionId: string;
  readonly consensusTimestamp: string;
  readonly amountTinybars: bigint;
  readonly payTo: string;
}

export interface PayX402Options {
  readonly url: string;
  readonly expected: X402Expectation;
  readonly payer: { readonly accountId: string; readonly key: PrivateKey };
  readonly mirror: MirrorClient;
  readonly policy: SpendPolicy;
  readonly journal: PaymentJournal;
  /** One key means one payment, however many attempts. */
  readonly idempotencyKey: string;
  readonly spentTodayTinybars: bigint;
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
  readonly settlement?: SettlementOptions;
}

/**
 * Buy an x402-protected resource at most once per idempotency key.
 *
 * 1. A journalled key is reconciled on the Mirror Node first: CONFIRMED or FAILED
 *    stops (the resource cannot be bought twice under one key), PENDING waits, and
 *    only EXPIRED allows a new attempt.
 * 2. The 402 challenge is checked against `expected` (from the seller's ENS records).
 * 3. The spend policy is checked against the live balance.
 * 4. The signed transfer's ID is journalled before the request is sent.
 * 5. The payment counts only once the Mirror Node shows it settled.
 */
export async function payX402(options: PayX402Options): Promise<PaidX402Response> {
  const doFetch = options.fetchImpl ?? fetch;
  const timeout = () => AbortSignal.timeout(options.timeoutMs ?? 60_000);
  const { journal, mirror, idempotencyKey } = options;

  const prior = journal.get(idempotencyKey);
  let attempt = 1;
  if (prior) {
    if (prior.state === "CONFIRMED") {
      throw new PaymentError(`Payment ${idempotencyKey} already settled; not paying again`);
    }
    if (prior.state === "FAILED") {
      throw new PaymentError(`Payment ${idempotencyKey} already failed; use a new key`);
    }
    if (prior.state === "PENDING") {
      const settlement = await awaitSettlement(mirror, prior, options.settlement);
      if (settlement.status === "CONFIRMED") {
        journal.put({
          ...prior,
          state: "CONFIRMED",
          consensusTimestamp: settlement.tx.consensus_timestamp,
          chargedFeeTinybars: String(settlement.tx.charged_tx_fee),
          updatedAt: new Date().toISOString(),
        });
        throw new PaymentError(
          `Payment ${idempotencyKey} settled in an earlier attempt; the resource was not received`,
        );
      }
      if (settlement.status === "FAILED") {
        journal.put({
          ...prior,
          state: "FAILED",
          failureReason: settlement.reason,
          updatedAt: new Date().toISOString(),
        });
        throw new PaymentError(`Payment ${idempotencyKey} failed: ${settlement.reason}`);
      }
      journal.put({ ...prior, state: "EXPIRED", updatedAt: new Date().toISOString() });
    }
    attempt = prior.attempt + 1;
  }

  const challenge = await doFetch(options.url, { signal: timeout() });
  const { paymentRequired, requirements } = readPaymentChallenge(challenge, options.expected);
  const amount = BigInt(requirements.amount);
  const feePayer = requirements.extra["feePayer"];
  if (typeof feePayer !== "string") throw new X402ClientError("Challenge has no fee payer");

  const account = await mirror.getAccount(options.payer.accountId);
  if (!account) throw new PaymentError(`Payer ${options.payer.accountId} not found`);
  const decision = checkSpend(options.policy, {
    destination: requirements.payTo,
    amountTinybars: amount,
    spentTodayTinybars: options.spentTodayTinybars,
    balanceTinybars: BigInt(account.balance.balance),
  });
  if (!decision.allowed) throw new SpendPolicyError(decision.reason);

  const header = await createPaymentHeader(options.payer, paymentRequired, requirements);
  const decoded = decodePaymentSignatureHeader(header);
  const inspected = inspectHbarPayment(String(decoded.payload["transaction"]), {
    payTo: requirements.payTo,
    amountTinybars: amount,
    feePayer,
  });
  if (!inspected.ok)
    throw new X402ClientError(`Own payment failed inspection: ${inspected.detail}`);
  const record: PaymentRecord = {
    key: idempotencyKey,
    state: "PENDING",
    from: options.payer.accountId,
    to: requirements.payTo,
    amountTinybars: amount.toString(),
    memo: "x402",
    transactionId: inspected.value.transactionId,
    expiresAtMs: inspected.value.expiresAtMs,
    attempt,
    updatedAt: new Date().toISOString(),
  };
  journal.put(record);

  let response: Response | undefined;
  try {
    response = await doFetch(options.url, {
      headers: { "PAYMENT-SIGNATURE": header },
      signal: timeout(),
    });
  } catch {
    // The payment may still have settled; the Mirror Node decides on the next attempt.
    throw new PaymentError(
      `Request failed after payment ${record.transactionId}; retry with the same key`,
    );
  }
  // A seller that settled says so in PAYMENT-RESPONSE even when it then fails to
  // deliver (it may have refunded); the caller must check `response.ok`.
  if (!response.ok && !response.headers.has("PAYMENT-RESPONSE")) {
    // Left PENDING: a seller could still have submitted it. Reconciled on retry.
    throw new PaymentError(
      `Seller answered HTTP ${String(response.status)} to payment ${record.transactionId}`,
    );
  }
  const settlement = await awaitSettlement(mirror, record, options.settlement);
  if (settlement.status !== "CONFIRMED") {
    journal.put({ ...record, state: settlement.status, updatedAt: new Date().toISOString() });
    throw new PaymentError(
      `Seller delivered but payment ${record.transactionId} is ${settlement.status}`,
    );
  }
  journal.put({
    ...record,
    state: "CONFIRMED",
    consensusTimestamp: settlement.tx.consensus_timestamp,
    chargedFeeTinybars: String(settlement.tx.charged_tx_fee),
    updatedAt: new Date().toISOString(),
  });
  return {
    response,
    transactionId: record.transactionId,
    consensusTimestamp: settlement.tx.consensus_timestamp,
    amountTinybars: amount,
    payTo: requirements.payTo,
  };
}
