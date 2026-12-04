import type { PrivateKey } from "@hiero-ledger/sdk";
import {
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
import { HBAR_ASSET, X402_NETWORK } from "./x402.js";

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
