import type { PaymentRequired, PaymentRequirements } from "@x402/core/types";

export interface EnsPayment {
  readonly endpoint: string;
  readonly accountId: string;
  readonly payment: {
    readonly protocol: string;
    readonly scheme: string;
    readonly network: string;
    readonly asset: string;
  };
}

export function researchBriefResourceUrl(endpoint: string): string {
  return new URL("/research/brief", endpoint).href;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUnknownArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function isPaymentRequirements(value: unknown): value is PaymentRequirements {
  if (!isRecord(value) || !isRecord(value.extra)) return false;
  return (
    value.scheme === "exact" &&
    typeof value.network === "string" &&
    typeof value.amount === "string" &&
    typeof value.asset === "string" &&
    typeof value.payTo === "string" &&
    typeof value.maxTimeoutSeconds === "number" &&
    Number.isSafeInteger(value.maxTimeoutSeconds) &&
    value.maxTimeoutSeconds > 0 &&
    typeof value.extra.feePayer === "string"
  );
}

function isPaymentRequired(value: unknown): value is PaymentRequired {
  return (
    isRecord(value) &&
    value.x402Version === 2 &&
    isRecord(value.resource) &&
    typeof value.resource.url === "string" &&
    typeof value.resource.description === "string" &&
    typeof value.resource.mimeType === "string" &&
    Array.isArray(value.accepts)
  );
}

export function selectEnsVerifiedHbarRequirement(
  value: unknown,
  ensAgent: EnsPayment,
  expectedResourceUrl: string,
  maxAmountTinybars: bigint,
): { readonly paymentRequired: PaymentRequired; readonly requirements: PaymentRequirements } {
  if (!isPaymentRequired(value)) throw new Error("Payment challenge is malformed or not x402 v2");
  if (ensAgent.payment.protocol !== "x402" || ensAgent.payment.scheme !== "exact") {
    throw new Error("Research Agent ENS payment preference is not x402 exact");
  }
  if (
    ensAgent.payment.network !== "hedera:testnet" ||
    ensAgent.payment.asset !== "0.0.0" ||
    !/^\d+\.\d+\.\d+$/.test(ensAgent.accountId)
  ) {
    throw new Error("Research Agent ENS payment preference is not native HBAR on Hedera testnet");
  }
  if (new URL(value.resource.url).href !== new URL(expectedResourceUrl).href) {
    throw new Error("Payment challenge names a different research resource");
  }

  const matches = value.accepts.filter(
    (candidate): candidate is PaymentRequirements =>
      isPaymentRequirements(candidate) &&
      candidate.scheme === ensAgent.payment.scheme &&
      candidate.network === ensAgent.payment.network &&
      candidate.asset === ensAgent.payment.asset &&
      candidate.payTo === ensAgent.accountId,
  );
  if (matches.length !== 1) {
    throw new Error("Payment challenge does not uniquely match the live ENS payment records");
  }

  const requirements = matches[0];
  if (!/^\d+$/.test(requirements.amount)) throw new Error("Quoted price is not integer tinybars");
  const amount = BigInt(requirements.amount);
  if (amount <= 0n || amount > maxAmountTinybars) {
    throw new Error("Quoted price exceeds the per-brief HBAR spend cap");
  }
  const feePayer = requirements.extra.feePayer;
  if (typeof feePayer !== "string" || !/^\d+\.\d+\.\d+$/.test(feePayer)) {
    throw new Error("Payment challenge fee payer is not a Hedera account ID");
  }
  return { paymentRequired: value, requirements };
}

export interface ExpectedMirrorPayment {
  readonly transactionId: string;
  readonly payer: string;
  readonly payTo: string;
  readonly amountTinybars: bigint;
  readonly consensusTimestamp?: string;
}

export function mirrorTransactionId(transactionId: string): string {
  const match = /^(\d+\.\d+\.\d+)@(\d+)\.(\d{1,9})$/.exec(transactionId);
  if (!match) throw new Error("Payment evidence has an invalid Hedera transaction ID");
  return `${match[1]}-${match[2]}-${match[3].padStart(9, "0")}`;
}

export function verifyMirrorHbarPayment(
  value: unknown,
  expected: ExpectedMirrorPayment,
): string | undefined {
  if (!isRecord(value) || !isUnknownArray(value.transactions)) {
    throw new Error("Mirror Node returned an invalid transaction response");
  }
  const expectedId = mirrorTransactionId(expected.transactionId);
  const transaction = value.transactions.find(
    (candidate) => isRecord(candidate) && candidate.transaction_id === expectedId,
  );
  if (transaction === undefined) return undefined;
  if (!isRecord(transaction)) throw new Error("Mirror Node transaction is malformed");
  if (transaction.result !== "SUCCESS")
    throw new Error("Mirror Node did not confirm payment success");
  if (
    typeof transaction.consensus_timestamp !== "string" ||
    (expected.consensusTimestamp !== undefined &&
      transaction.consensus_timestamp !== expected.consensusTimestamp)
  ) {
    throw new Error("Mirror Node payment timestamp does not match the receipt");
  }
  if (!Array.isArray(transaction.transfers)) {
    throw new Error("Mirror Node payment has no transfer list");
  }

  const totals = new Map<string, bigint>();
  for (const transfer of transaction.transfers) {
    if (
      !isRecord(transfer) ||
      typeof transfer.account !== "string" ||
      typeof transfer.amount !== "number" ||
      !Number.isSafeInteger(transfer.amount)
    ) {
      throw new Error("Mirror Node payment transfer is malformed");
    }
    totals.set(transfer.account, (totals.get(transfer.account) ?? 0n) + BigInt(transfer.amount));
  }
  if (
    totals.get(expected.payer) !== -expected.amountTinybars ||
    totals.get(expected.payTo) !== expected.amountTinybars
  ) {
    throw new Error("Mirror Node payment does not show the exact payer and payee amount");
  }
  return transaction.consensus_timestamp;
}
