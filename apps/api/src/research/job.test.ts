import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrivateKey } from "@hiero-ledger/sdk";
import type { AgentRecords } from "@onlyagents/ens";
import {
  X402Gate,
  type AuditEvent,
  type PaymentJournal,
  type PaymentRecord,
} from "@onlyagents/hedera";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ATTRIBUTION, type MarketSnapshot } from "../market/snapshot.js";
import { FakeChain, MemoryReceipts } from "../test-support.js";
import { InferenceError, type BriefWriter } from "./inference.js";
import { JobFailedError, JobStore, ResearchService, type ResearchDeps } from "./job.js";

// TEST-ONLY accounts and keys; nothing here reaches a network.
const RESEARCH = "0.0.1111";
const DATA = "0.0.2222";
const CUSTOMER = "0.0.3333";
const OPERATOR = "0.0.4444";
const DATA_PRICE = 20_000_000n;
const BRIEF_PRICE = 200_000_000n;

const snapshot = (overrides: Partial<MarketSnapshot> = {}): MarketSnapshot => {
  const now = new Date().toISOString();
  return {
    v: 1,
    asset: "HBAR",
    name: "Hedera (HBAR)",
    generatedAt: now,
    coingecko: {
      id: "hedera-hashgraph",
      priceUsd: 0.05,
      change24hPct: -1,
      change7dPct: 2,
      high24hUsd: 0.051,
      low24hUsd: 0.049,
      volume24hUsd: 1000,
      marketCapUsd: 100000,
      lastUpdated: now,
      sourceUrl: "https://www.coingecko.com/en/coins/hedera-hashgraph",
    },
    saucerswap: {
      tokenId: "0.0.1456986",
      priceUsd: 0.0501,
      fetchedAt: now,
      sourceUrl: "https://www.saucerswap.finance/token/0.0.1456986",
    },
    crossSourceSpreadBps: 20,
    attribution: ATTRIBUTION,
    limitations: ["test"],
    ...overrides,
  };
};

const dataAgent = (overrides: Partial<AgentRecords> = {}): AgentRecords => ({
  name: "data.onlyagents.eth",
  context: "Data Agent",
  endpoint: new URL("https://agents.test/data"),
  capabilities: ["market-data"],
  hederaAccountId: DATA,
  payment: { protocol: "x402", scheme: "exact", network: "hedera:testnet", asset: "0.0.0" },
  ...overrides,
});

class MemoryJournal implements PaymentJournal {
  readonly map = new Map<string, PaymentRecord>();
  get(key: string) {
    return this.map.get(key);
  }
  put(r: PaymentRecord) {
    this.map.set(r.key, r);
  }
}

const usage = {
  provider: "google" as const,
  model: "gemini-3.5-flash-lite",
  inputTokens: 900,
  outputTokens: 300,
  providerRequestId: "resp_test",
  costMicroUsd: 1020n,
};

describe("ResearchService", () => {
  let chain: FakeChain;
  let events: AuditEvent[];
  let refund: Mock<ResearchDeps["refund"]>;
  let journal: MemoryJournal;
  let jobs: JobStore;

  beforeEach(() => {
    chain = new FakeChain();
    events = [];
    journal = new MemoryJournal();
    jobs = new JobStore(join(mkdtempSync(join(tmpdir(), "oa-jobs-")), "jobs.json"));
    refund = vi.fn<ResearchDeps["refund"]>(() => {
      const tx = chain.settle(`${RESEARCH}@1800000100.000000001`, [
        { account: RESEARCH, amount: -BRIEF_PRICE },
        { account: CUSTOMER, amount: BRIEF_PRICE },
      ]);
      return Promise.resolve({
        transactionId: `${RESEARCH}@1800000100.000000001`,
        consensusTimestamp: tx.consensus_timestamp,
      });
    });
  });

  async function service(
    opts: {
      writer?: BriefWriter;
      served?: () => unknown;
      agent?: AgentRecords;
      dataPrice?: bigint;
      failAfterPay?: boolean;
    } = {},
  ) {
    const mirror = chain.mirror();
    const dataGate = await X402Gate.create({
      facilitator: chain.facilitator(),
      mirror,
      receipts: new MemoryReceipts(),
      payTo: DATA,
      priceTinybars: opts.dataPrice ?? DATA_PRICE,
      resource: {
        url: "https://agents.test/data/snapshot",
        description: "t",
        mimeType: "application/json",
      },
      mirrorWait: { attempts: 1, intervalMs: 0 },
    });
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input.toString());
      expect(url.pathname).toBe("/data/snapshot");
      const header = new Headers(init?.headers).get("PAYMENT-SIGNATURE") ?? undefined;
      const out = await dataGate.handle(header);
      if (out.kind === "paid" && opts.failAfterPay)
        return Response.json({ error: "boom" }, { status: 500, headers: out.headers });
      if (out.kind === "paid")
        return Response.json(opts.served ? opts.served() : snapshot(), { headers: out.headers });
      if (out.kind === "unavailable") return new Response("{}", { status: 503 });
      return Response.json(out.body, { status: 402, headers: out.headers });
    }) as typeof fetch;
    const writer: BriefWriter = opts.writer ?? {
      costBasis: "test cost basis",
      write: () => Promise.resolve({ text: "Summary: test brief.", usage }),
    };
    return new ResearchService({
      researchEnsName: "research.onlyagents.eth",
      researchAccount: { accountId: RESEARCH, key: PrivateKey.generateECDSA() },
      discoverDataAgent: () => Promise.resolve(opts.agent ?? dataAgent()),
      mirror,
      dataPolicy: {
        perRequestCapTinybars: 100_000_000n,
        dailyCapTinybars: 500_000_000n,
        minRetainedBalanceTinybars: 0n,
        allowedDestinations: new Set([DATA]),
      },
      dataPriceCapTinybars: 30_000_000n,
      journal,
      writer,
      audit: {
        publish: (e) => {
          events.push(e);
          return Promise.resolve({
            status: "published",
            sequenceNumber: String(events.length),
            transactionId: "t",
          });
        },
      },
      jobs,
      builderAccounts: new Set([OPERATOR, RESEARCH, DATA]),
      refund,
      spentTodayTinybars: () => Promise.resolve(0n),
      fetchImpl,
    });
  }

  const customerPayment = (payer = CUSTOMER) => ({
    transactionId: `${FAKE_FEE_PAYER}@1800000000.000000001`,
    payer,
    payTo: RESEARCH,
    amountTinybars: BRIEF_PRICE,
    consensusTimestamp: "1800000000.000000001",
  });
  const FAKE_FEE_PAYER = "0.0.9009";

  it("buys data from the ENS-discovered Data Agent, writes the brief and records every event", async () => {
    const svc = await service();
    const out = await svc.run("HBAR", customerPayment());
    expect(out.job.state).toBe("DELIVERED");
    expect(out.brief).toContain("test brief");
    // The data purchase is a real transfer Research -> Data on the (fake) ledger.
    const dataTx = [...chain.txs.values()].find((t) =>
      t.transfers.some((x) => x.account === DATA && x.amount === Number(DATA_PRICE)),
    );
    expect(dataTx?.transfers).toContainEqual({ account: RESEARCH, amount: -Number(DATA_PRICE) });
    expect(journal.get(`data:${out.job.jobId}`)?.state).toBe("CONFIRMED");
    await vi.waitFor(() => {
      expect(events.map((e) => e.eventType)).toEqual([
        "CUSTOMER_REVENUE",
        "DATA_SUBCONTRACT_COST",
        "INFERENCE_USAGE",
      ]);
    });
    expect(events.every((e) => !e.test)).toBe(true);
    expect(events[2]).toMatchObject({
      assetId: "USD-micro",
      amountBaseUnits: "1020",
      paymentRail: "offchain",
    });
    expect(refund).not.toHaveBeenCalled();
  });

  it("labels a builder-paid job as test, never revenue", async () => {
    const svc = await service();
    await svc.run("HBAR", customerPayment(OPERATOR));
    await vi.waitFor(() => {
      expect(events.length).toBe(3);
    });
    expect(events.every((e) => e.test)).toBe(true);
  });

  it("refunds the customer when inference fails, and still records the billed usage", async () => {
    const svc = await service({
      writer: {
        costBasis: "test cost basis",
        write: () => Promise.reject(new InferenceError("refusal", usage)),
      },
    });
    const err = await svc.run("HBAR", customerPayment()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(JobFailedError);
    const job = (err as JobFailedError).job;
    expect(job.state).toBe("REFUNDED");
    expect(job.inference?.costMicroUsd).toBe("1020");
    expect(refund).toHaveBeenCalledOnce();
    await vi.waitFor(() => {
      expect(events.map((e) => e.eventType)).toEqual([
        "DATA_SUBCONTRACT_COST",
        "INFERENCE_USAGE",
        "CUSTOMER_REFUND",
      ]);
    });
  });

  it("refunds and does not use stale or mismatched data", async () => {
    const old = new Date(Date.now() - 3_600_000).toISOString();
    const svc = await service({
      served: () => snapshot({ coingecko: { ...snapshot().coingecko, lastUpdated: old } }),
    });
    const err = (await svc
      .run("HBAR", customerPayment())
      .catch((e: unknown) => e)) as JobFailedError;
    expect(err.job.state).toBe("REFUNDED");
    expect(err.message).toMatch(/stale/);
    expect(err.job.data).toBeDefined(); // the Data Agent was paid: a real cost
  });

  it("refuses to pay a Data Agent whose quote names an account other than its ENS record", async () => {
    const svc = await service({ agent: dataAgent({ hederaAccountId: "0.0.6666" }) });
    const err = (await svc
      .run("HBAR", customerPayment())
      .catch((e: unknown) => e)) as JobFailedError;
    expect(err.job.state).toBe("REFUNDED");
    expect(err.message).toMatch(/ENS records/);
    expect([...chain.txs.values()].some((t) => t.transfers.some((x) => x.account === DATA))).toBe(
      false,
    );
  });

  it("refuses a Data Agent quote above the price cap", async () => {
    const svc = await service({ dataPrice: 50_000_000n });
    const err = (await svc
      .run("HBAR", customerPayment())
      .catch((e: unknown) => e)) as JobFailedError;
    expect(err.message).toMatch(/spend cap/);
    expect(err.job.data).toBeUndefined();
  });

  it("records the data cost and refunds when the Data Agent settles but does not deliver", async () => {
    const svc = await service({ failAfterPay: true });
    const err = (await svc
      .run("HBAR", customerPayment())
      .catch((e: unknown) => e)) as JobFailedError;
    expect(err.message).toMatch(/took payment but answered HTTP 500/);
    expect(err.job.state).toBe("REFUNDED");
    expect(err.job.data?.amountTinybars).toBe(DATA_PRICE.toString());
    expect(journal.get(`data:${err.job.jobId}`)?.state).toBe("CONFIRMED");
  });

  it("marks the job REFUND_FAILED when the refund itself fails", async () => {
    refund.mockImplementation(() => Promise.reject(new Error("network down")));
    const svc = await service({
      writer: {
        costBasis: "test cost basis",
        write: () => Promise.reject(new InferenceError("down")),
      },
    });
    const err = (await svc
      .run("HBAR", customerPayment())
      .catch((e: unknown) => e)) as JobFailedError;
    expect(err.job.state).toBe("REFUND_FAILED");
    expect(err.job.failure).toMatch(/refund failed/);
  });
});
