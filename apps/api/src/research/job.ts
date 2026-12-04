import { randomUUID } from "node:crypto";
import type { AgentRecords } from "@onlyagents/ens";
import {
  JsonRecordFile,
  payX402,
  type AuditEvent,
  type PaymentJournal,
  type SpendPolicy,
  type X402PaidReceipt,
} from "@onlyagents/hedera";
import type { PrivateKey } from "@hiero-ledger/sdk";
import type { MirrorClient } from "@onlyagents/hedera";
import { z } from "zod";
import type { AuditSink, AuditStatus } from "../audit-log.js";
import type { AssetSymbol } from "../market/assets.js";
import { validateSnapshot, type MarketSnapshot } from "../market/snapshot.js";
import { InferenceError, type BriefWriter, type InferenceUsage } from "./inference.js";

/**
 * One paid research job, run only after the customer's payment is confirmed on
 * the Mirror Node:
 *   PAID -> DATA_PURCHASED -> DELIVERED
 *   any failure after PAID -> REFUNDED (or REFUND_FAILED, visible, never hidden)
 * HCS audit events are published after the outcome is decided and never change it.
 */

const accountId = z.string().regex(/^\d+\.\d+\.\d+$/);
const txRef = z.strictObject({
  transactionId: z.string(),
  amountTinybars: z.string().regex(/^\d+$/),
  consensusTimestamp: z.string(),
});

export const jobSchema = z.strictObject({
  jobId: z.uuid(),
  asset: z.string(),
  state: z.enum(["PAID", "DATA_PURCHASED", "DELIVERED", "REFUNDED", "REFUND_FAILED"]),
  customer: txRef.extend({ payer: accountId }),
  /** True when the payer is a builder-controlled account: never counted as revenue. */
  builderPayer: z.boolean(),
  data: txRef
    .extend({ agentEnsName: z.string(), payTo: accountId, snapshotAt: z.string() })
    .optional(),
  inference: z
    .strictObject({
      provider: z.string(),
      model: z.string(),
      inputTokens: z.number().int(),
      outputTokens: z.number().int(),
      providerRequestId: z.string(),
      costMicroUsd: z.string().regex(/^\d+$/),
    })
    .optional(),
  refund: txRef.optional(),
  failure: z.string().max(300).optional(),
  audit: z.array(z.strictObject({ eventType: z.string(), status: z.string(), detail: z.string() })),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Job = z.infer<typeof jobSchema>;

export class JobStore {
  private readonly file: JsonRecordFile<Job>;
  constructor(path: string) {
    this.file = new JsonRecordFile(path, jobSchema, "Job store");
  }
  get(jobId: string): Job | undefined {
    return this.file.get(jobId);
  }
  put(job: Job): void {
    this.file.put(job.jobId, job);
  }
}

export interface ResearchDeps {
  readonly researchEnsName: string;
  readonly researchAccount: { readonly accountId: string; readonly key: PrivateKey };
  /** Live ENS discovery of the Data Agent, endpoint required. Throws on any problem. */
  readonly discoverDataAgent: () => Promise<AgentRecords>;
  readonly mirror: MirrorClient;
  readonly dataPolicy: SpendPolicy;
  readonly dataPriceCapTinybars: bigint;
  readonly journal: PaymentJournal;
  readonly writer: BriefWriter;
  readonly audit: AuditSink;
  readonly jobs: JobStore;
  /** Builder-controlled accounts; their payments are labelled test, never revenue. */
  readonly builderAccounts: ReadonlySet<string>;
  /** Pay a refund to the customer; must verify on the Mirror Node before returning. */
  readonly refund: (job: Job) => Promise<{ transactionId: string; consensusTimestamp: string }>;
  readonly spentTodayTinybars: () => Promise<bigint>;
  readonly fetchImpl?: typeof fetch;
  readonly now?: () => number;
}

export interface DeliveredBrief {
  readonly job: Job;
  readonly brief: string;
  readonly snapshot: MarketSnapshot;
}

export class JobFailedError extends Error {
  constructor(
    message: string,
    readonly job: Job,
  ) {
    super(message);
    this.name = "JobFailedError";
  }
}

export class ResearchService {
  constructor(private readonly deps: ResearchDeps) {}

  private now(): number {
    return (this.deps.now ?? Date.now)();
  }

  private save(job: Job, update: Partial<Job>): Job {
    const next = { ...job, ...update, updatedAt: new Date(this.now()).toISOString() };
    this.deps.jobs.put(next);
    return next;
  }

  /** Run a job for a payment the x402 gate has already confirmed. */
  async run(asset: AssetSymbol, payment: X402PaidReceipt): Promise<DeliveredBrief> {
    const created = new Date(this.now()).toISOString();
    let job: Job = jobSchema.parse({
      jobId: randomUUID(),
      asset,
      state: "PAID",
      customer: {
        payer: payment.payer,
        transactionId: payment.transactionId,
        amountTinybars: payment.amountTinybars.toString(),
        consensusTimestamp: payment.consensusTimestamp,
      },
      builderPayer: this.deps.builderAccounts.has(payment.payer),
      audit: [],
      createdAt: created,
      updatedAt: created,
    });
    this.deps.jobs.put(job);

    let usage: InferenceUsage | undefined;
    try {
      const { job: withData, snapshot } = await this.buyData(job, asset);
      job = withData;
      let text: string;
      try {
        const written = await this.deps.writer.write(snapshot);
        usage = written.usage;
        text = written.text;
      } catch (error) {
        if (error instanceof InferenceError && error.usage) usage = error.usage;
        throw error;
      } finally {
        if (usage)
          job = this.save(job, {
            inference: { ...usage, costMicroUsd: usage.costMicroUsd.toString() },
          });
      }
      job = this.save(job, { state: "DELIVERED" });
      void this.publishAudit(job);
      return { job, brief: text, snapshot };
    } catch (error) {
      const reason = (error instanceof Error ? error.message : String(error)).slice(0, 300);
      // Reload: a step may have saved progress (such as a paid data purchase) before failing.
      job = this.save(this.deps.jobs.get(job.jobId) ?? job, { failure: reason });
      try {
        const refund = await this.deps.refund(job);
        job = this.save(job, {
          state: "REFUNDED",
          refund: { ...refund, amountTinybars: job.customer.amountTinybars },
        });
      } catch (refundError) {
        job = this.save(job, {
          state: "REFUND_FAILED",
          failure:
            `${reason}; refund failed: ${refundError instanceof Error ? refundError.message : String(refundError)}`.slice(
              0,
              300,
            ),
        });
      }
      void this.publishAudit(job);
      throw new JobFailedError(reason, job);
    }
  }

  private async buyData(
    job: Job,
    asset: AssetSymbol,
  ): Promise<{ job: Job; snapshot: MarketSnapshot }> {
    const agent = await this.deps.discoverDataAgent();
    if (!agent.capabilities.includes("market-data"))
      throw new Error("Data Agent lacks market-data capability");
    if (!agent.endpoint) throw new Error("Data Agent has no endpoint in ENS");
    const url = new URL(
      `snapshot?asset=${asset}`,
      agent.endpoint.href.endsWith("/") ? agent.endpoint : `${agent.endpoint.href}/`,
    );
    const paid = await payX402({
      url: url.href,
      expected: {
        payTo: agent.hederaAccountId,
        asset: agent.payment.asset,
        maxAmountTinybars: this.deps.dataPriceCapTinybars,
      },
      payer: this.deps.researchAccount,
      mirror: this.deps.mirror,
      policy: this.deps.dataPolicy,
      journal: this.deps.journal,
      idempotencyKey: `data:${job.jobId}`,
      spentTodayTinybars: await this.deps.spentTodayTinybars(),
      ...(this.deps.fetchImpl ? { fetchImpl: this.deps.fetchImpl } : {}),
    });
    const withData = this.save(job, {
      state: "DATA_PURCHASED",
      data: {
        agentEnsName: agent.name,
        payTo: paid.payTo,
        transactionId: paid.transactionId,
        amountTinybars: paid.amountTinybars.toString(),
        consensusTimestamp: paid.consensusTimestamp,
        snapshotAt: "",
      },
    });
    if (!paid.response.ok)
      throw new Error(`Data Agent took payment but answered HTTP ${String(paid.response.status)}`);
    let body: unknown;
    try {
      body = await paid.response.json();
    } catch {
      throw new Error("Data Agent response is not JSON");
    }
    const checked = validateSnapshot(body, asset, this.now());
    if (!checked.ok) throw new Error(`Data Agent snapshot rejected: ${checked.reason}`);
    const data = withData.data;
    return {
      job: this.save(
        withData,
        data ? { data: { ...data, snapshotAt: checked.snapshot.generatedAt } } : {},
      ),
      snapshot: checked.snapshot,
    };
  }

  /** Build the job's public audit events. References and amounts only, no brief content. */
  events(job: Job): AuditEvent[] {
    const base = {
      v: 1 as const,
      network: "hedera:testnet" as const,
      agentEnsName: this.deps.researchEnsName,
      jobId: job.jobId,
      test: job.builderPayer,
    };
    const at = () => new Date(this.now()).toISOString();
    const events: AuditEvent[] = [];
    if (job.state === "DELIVERED") {
      events.push({
        ...base,
        eventId: randomUUID(),
        eventType: "CUSTOMER_REVENUE",
        occurredAt: at(),
        fromAccountId: job.customer.payer,
        toAccountId: this.deps.researchAccount.accountId,
        amountBaseUnits: job.customer.amountTinybars,
        assetId: "0.0.0",
        transactionId: job.customer.transactionId,
        paymentRail: "hedera",
      });
    }
    if (job.data) {
      events.push({
        ...base,
        eventId: randomUUID(),
        eventType: "DATA_SUBCONTRACT_COST",
        occurredAt: at(),
        counterpartyEnsName: job.data.agentEnsName,
        fromAccountId: this.deps.researchAccount.accountId,
        toAccountId: job.data.payTo,
        amountBaseUnits: job.data.amountTinybars,
        assetId: "0.0.0",
        transactionId: job.data.transactionId,
        paymentRail: "hedera",
      });
    }
    if (job.inference) {
      events.push({
        ...base,
        eventId: randomUUID(),
        eventType: "INFERENCE_USAGE",
        occurredAt: at(),
        amountBaseUnits: job.inference.costMicroUsd,
        assetId: "USD-micro",
        paymentRail: "offchain",
        costBasis: this.deps.writer.costBasis,
        inference: {
          provider: job.inference.provider,
          model: job.inference.model,
          inputTokens: job.inference.inputTokens,
          outputTokens: job.inference.outputTokens,
          providerRequestId: job.inference.providerRequestId,
        },
      });
    }
    if (job.refund) {
      events.push({
        ...base,
        eventId: randomUUID(),
        eventType: "CUSTOMER_REFUND",
        occurredAt: at(),
        fromAccountId: this.deps.researchAccount.accountId,
        toAccountId: job.customer.payer,
        amountBaseUnits: job.refund.amountTinybars,
        assetId: "0.0.0",
        transactionId: job.refund.transactionId,
        paymentRail: "hedera",
      });
    }
    return events;
  }

  private async publishAudit(job: Job): Promise<void> {
    const results: Job["audit"] = [];
    for (const event of this.events(job)) {
      const status: AuditStatus = await this.deps.audit.publish(event);
      results.push({
        eventType: event.eventType,
        status: status.status,
        detail: status.status === "published" ? `seq ${status.sequenceNumber}` : status.error,
      });
    }
    const latest = this.deps.jobs.get(job.jobId) ?? job;
    this.save(latest, { audit: results });
  }
}
