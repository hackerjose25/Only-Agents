import {
  auditEventSchema,
  feePaidBy,
  verifyHbarTransfer,
  type AuditEvent,
  type MirrorClient,
  type MirrorTransaction,
} from "@onlyagents/hedera";

/**
 * The public revenue/cost ledger, rebuilt from public data on every request:
 * - HCS audit events (the index: which payment belongs to which job, and the
 *   off-chain inference usage records);
 * - the Mirror Node (the proof: every HBAR line is re-verified against the
 *   transaction it names; an unverifiable line is shown but not counted).
 * Currencies are never mixed: HBAR totals in tinybars, inference in micro-USD.
 */

export interface LedgerOptions {
  readonly mirror: MirrorClient;
  readonly topicId: string;
  readonly researchAccountId: string;
  /** Accounts controlled by the builders; their customer payments are test activity. */
  readonly builderAccounts?: ReadonlySet<string>;
  /** Fees are counted from this Unix time on (the first job's era), in seconds. */
  readonly sinceSeconds: bigint;
}

export interface LedgerLine {
  readonly eventType: AuditEvent["eventType"];
  readonly hcsSequence: number;
  readonly hcsConsensus: string;
  readonly transactionId?: string;
  readonly consensusTimestamp?: string;
  readonly from?: string;
  readonly to?: string;
  readonly amount?: string;
  readonly unit: "tinybar" | "micro-USD" | "none";
  readonly rail?: "hedera" | "offchain";
  readonly verified: boolean | "not-applicable";
  readonly verificationNote?: string;
  readonly inference?: AuditEvent["inference"];
  readonly costBasis?: string;
}

export interface LedgerJob {
  readonly jobId: string;
  readonly test: boolean;
  readonly lines: readonly LedgerLine[];
}

export interface CurrencyTotals {
  readonly revenueTinybars: string;
  readonly refundsTinybars: string;
  readonly dataCostTinybars: string;
  readonly netBeforeFeesTinybars: string;
  readonly inferenceMicroUsd: string;
  readonly jobs: number;
}

export interface Ledger {
  readonly generatedAt: string;
  readonly network: "hedera:testnet";
  readonly researchAccountId: string;
  readonly topicId: string;
  readonly external: CurrencyTotals;
  readonly test: CurrencyTotals;
  readonly networkFeesTinybars: string;
  readonly networkFeeTransactions: number;
  readonly jobs: readonly LedgerJob[];
  readonly notes: readonly string[];
}

const HBAR_EVENTS = new Set(["CUSTOMER_REVENUE", "CUSTOMER_REFUND", "DATA_SUBCONTRACT_COST"]);

export async function buildLedger(options: LedgerOptions): Promise<Ledger> {
  const { mirror } = options;
  const messages = await mirror.listTopicMessages(options.topicId);
  const txCache = new Map<string, Promise<MirrorTransaction | undefined>>();
  const lookup = (id: string) => {
    let hit = txCache.get(id);
    if (!hit) {
      hit = mirror.getTransaction(id);
      txCache.set(id, hit);
    }
    return hit;
  };

  const byJob = new Map<string, { test: boolean; lines: LedgerLine[] }>();
  for (const message of messages) {
    let event: AuditEvent;
    try {
      const parsed = auditEventSchema.safeParse(
        JSON.parse(Buffer.from(message.message, "base64").toString("utf8")),
      );
      if (!parsed.success) continue;
      event = parsed.data;
    } catch {
      continue;
    }
    if (event.jobId === undefined) continue; // test events from setup milestones

    let verified: LedgerLine["verified"] = "not-applicable";
    let verificationNote: string | undefined;
    let consensusTimestamp: string | undefined;
    if (HBAR_EVENTS.has(event.eventType)) {
      verified = false;
      if (
        event.transactionId &&
        event.fromAccountId &&
        event.toAccountId &&
        event.amountBaseUnits
      ) {
        const tx = await lookup(event.transactionId);
        if (!tx) {
          verificationNote = "transaction not found on the Mirror Node";
        } else {
          const check = verifyHbarTransfer(tx, {
            from: event.fromAccountId,
            to: event.toAccountId,
            amountTinybars: BigInt(event.amountBaseUnits),
          });
          verified = check.ok;
          consensusTimestamp = tx.consensus_timestamp;
          if (!check.ok) verificationNote = check.reason;
        }
      } else {
        verificationNote = "event lacks transaction details";
      }
    }

    const line: LedgerLine = {
      eventType: event.eventType,
      hcsSequence: message.sequence_number,
      hcsConsensus: message.consensus_timestamp,
      unit:
        event.eventType === "INFERENCE_USAGE"
          ? "micro-USD"
          : event.amountBaseUnits !== undefined
            ? "tinybar"
            : "none",
      verified,
      ...(event.transactionId !== undefined ? { transactionId: event.transactionId } : {}),
      ...(consensusTimestamp !== undefined ? { consensusTimestamp } : {}),
      ...(event.fromAccountId !== undefined ? { from: event.fromAccountId } : {}),
      ...(event.toAccountId !== undefined ? { to: event.toAccountId } : {}),
      ...(event.amountBaseUnits !== undefined ? { amount: event.amountBaseUnits } : {}),
      ...(event.paymentRail !== undefined ? { rail: event.paymentRail } : {}),
      ...(verificationNote !== undefined ? { verificationNote } : {}),
      ...(event.inference !== undefined ? { inference: event.inference } : {}),
      ...(event.costBasis !== undefined ? { costBasis: event.costBasis } : {}),
    };
    const builderPayer =
      event.eventType === "CUSTOMER_REVENUE" &&
      event.fromAccountId !== undefined &&
      options.builderAccounts?.has(event.fromAccountId) === true;
    const entry = byJob.get(event.jobId) ?? { test: event.test || builderPayer, lines: [] };
    entry.test = entry.test || event.test || builderPayer;
    entry.lines.push(line);
    byJob.set(event.jobId, entry);
  }

  const jobs: LedgerJob[] = [...byJob].map(([jobId, j]) => ({
    jobId,
    test: j.test,
    lines: j.lines,
  }));
  const totals = (test: boolean): CurrencyTotals => {
    let revenue = 0n;
    let refunds = 0n;
    let data = 0n;
    let inference = 0n;
    const selected = jobs.filter((j) => j.test === test);
    for (const job of selected) {
      for (const line of job.lines) {
        if (line.eventType === "INFERENCE_USAGE" && line.amount) inference += BigInt(line.amount);
        if (line.verified !== true || !line.amount) continue;
        if (line.eventType === "CUSTOMER_REVENUE") revenue += BigInt(line.amount);
        if (line.eventType === "CUSTOMER_REFUND") refunds += BigInt(line.amount);
        if (line.eventType === "DATA_SUBCONTRACT_COST") data += BigInt(line.amount);
      }
    }
    return {
      revenueTinybars: revenue.toString(),
      refundsTinybars: refunds.toString(),
      dataCostTinybars: data.toString(),
      netBeforeFeesTinybars: (revenue - refunds - data).toString(),
      inferenceMicroUsd: inference.toString(),
      jobs: selected.length,
    };
  };

  // Network fees the Research Agent itself paid (HCS events, refunds). Its x402
  // purchases have their fee paid by the facilitator, so they add nothing here.
  let fees = 0n;
  let feeCount = 0;
  for (const tx of await mirror.listTransactions(options.researchAccountId, options.sinceSeconds)) {
    const fee = feePaidBy(tx, options.researchAccountId);
    if (fee > 0n) {
      fees += fee;
      feeCount++;
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    network: "hedera:testnet",
    researchAccountId: options.researchAccountId,
    topicId: options.topicId,
    external: totals(false),
    test: totals(true),
    networkFeesTinybars: fees.toString(),
    networkFeeTransactions: feeCount,
    jobs,
    notes: [
      "HBAR lines count only when the Mirror Node confirms the exact transfer they name.",
      "HCS events index the business; they do not by themselves prove a payment.",
      "Inference is billed off-chain in USD by the model provider; figures are provider-reported tokens at list price.",
      "Test jobs (builder-controlled payer) are shown separately and are not revenue.",
      "Configured builder-controlled payer accounts are classified as test activity even if an HCS event predates that account configuration.",
      "Network fees cover every fee-paying transaction of the Research Agent account since the ledger start.",
    ],
  };
}
