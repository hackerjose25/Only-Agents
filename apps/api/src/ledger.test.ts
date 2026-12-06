import type { AuditEvent } from "@onlyagents/hedera";
import { describe, expect, it } from "vitest";
import { buildLedger } from "./ledger.js";
import { FakeChain } from "./test-support.js";

// TEST-ONLY: made-up accounts and transactions on a fake Mirror Node.
const RESEARCH = "0.0.1111";
const DATA = "0.0.2222";
const CUSTOMER = "0.0.3333";
const BUILDER = "0.0.4444";
const JOB = "11111111-1111-4111-8111-111111111111";
const TEST_JOB = "22222222-2222-4222-8222-222222222222";

function publish(chain: FakeChain, event: Partial<AuditEvent>) {
  const full = {
    v: 1,
    eventId: "33333333-3333-4333-8333-33333333333" + String(chain.topic.length),
    occurredAt: "2026-12-04T00:00:00.000Z",
    network: "hedera:testnet",
    test: false,
    ...event,
  };
  chain.topic.push({
    sequence_number: chain.topic.length + 1,
    consensus_timestamp: `1800000500.00000000${String(chain.topic.length)}`,
    message: Buffer.from(JSON.stringify(full)).toString("base64"),
  });
}

describe("buildLedger", () => {
  it("counts only Mirror Node-verified HBAR lines and keeps currencies and test jobs apart", async () => {
    const chain = new FakeChain();
    const revenueId = "0.0.9009@1800000001.000000001";
    chain.settle(revenueId, [
      { account: CUSTOMER, amount: -200n },
      { account: RESEARCH, amount: 200n },
    ]);
    const dataId = "0.0.9009@1800000002.000000001";
    chain.settle(dataId, [
      { account: RESEARCH, amount: -20n },
      { account: DATA, amount: 20n },
    ]);
    // An HCS event claiming 999 for a transfer that moved 200: shown, not counted.
    const liarId = "0.0.9009@1800000003.000000001";
    chain.settle(liarId, [
      { account: CUSTOMER, amount: -200n },
      { account: RESEARCH, amount: 200n },
    ]);
    const hcsFeeId = `${RESEARCH}@1800000004.000000001`;
    chain.settle(hcsFeeId, [], 7000n);

    const hbar = { assetId: "0.0.0", paymentRail: "hedera" as const };
    publish(chain, {
      jobId: JOB,
      eventType: "CUSTOMER_REVENUE",
      fromAccountId: CUSTOMER,
      toAccountId: RESEARCH,
      amountBaseUnits: "200",
      transactionId: revenueId,
      ...hbar,
    });
    publish(chain, {
      jobId: JOB,
      eventType: "DATA_SUBCONTRACT_COST",
      fromAccountId: RESEARCH,
      toAccountId: DATA,
      amountBaseUnits: "20",
      transactionId: dataId,
      ...hbar,
    });
    publish(chain, {
      jobId: JOB,
      eventType: "INFERENCE_USAGE",
      amountBaseUnits: "9600",
      assetId: "USD-micro",
      paymentRail: "offchain",
      inference: {
        provider: "anthropic",
        model: "m",
        inputTokens: 1,
        outputTokens: 1,
        providerRequestId: "msg",
      },
    });
    publish(chain, {
      jobId: TEST_JOB,
      test: true,
      eventType: "CUSTOMER_REVENUE",
      fromAccountId: CUSTOMER,
      toAccountId: RESEARCH,
      amountBaseUnits: "999",
      transactionId: liarId,
      ...hbar,
    });
    publish(chain, { eventType: "TEST_TRANSFER", test: true }); // setup event without a job: ignored

    const ledger = await buildLedger({
      mirror: chain.mirror(),
      topicId: "0.0.7",
      researchAccountId: RESEARCH,
      sinceSeconds: 0n,
    });
    expect(ledger.external).toMatchObject({
      revenueTinybars: "200",
      dataCostTinybars: "20",
      refundsTinybars: "0",
      netBeforeFeesTinybars: "180",
      inferenceMicroUsd: "9600",
      jobs: 1,
    });
    expect(ledger.test).toMatchObject({ revenueTinybars: "0", jobs: 1 });
    const liar = ledger.jobs.find((j) => j.jobId === TEST_JOB)?.lines[0];
    expect(liar).toMatchObject({
      verified: false,
      verificationNote: "destination did not receive the expected amount",
    });
    expect(ledger.networkFeesTinybars).toBe("7000");
    expect(ledger.networkFeeTransactions).toBe(1);
  });

  it("does not count a revenue event whose transaction is missing", async () => {
    const chain = new FakeChain();
    publish(chain, {
      jobId: JOB,
      eventType: "CUSTOMER_REVENUE",
      fromAccountId: CUSTOMER,
      toAccountId: RESEARCH,
      amountBaseUnits: "200",
      transactionId: "0.0.9009@1800000009.000000001",
      assetId: "0.0.0",
      paymentRail: "hedera",
    });
    const ledger = await buildLedger({
      mirror: chain.mirror(),
      topicId: "0.0.7",
      researchAccountId: RESEARCH,
      sinceSeconds: 0n,
    });
    expect(ledger.external.revenueTinybars).toBe("0");
    expect(ledger.jobs[0]?.lines[0]?.verificationNote).toMatch(/not found/);
  });

  it("counts a configured buyer account as external unless it is known to be builder-controlled", async () => {
    const chain = new FakeChain();
    const revenueId = "0.0.9009@1800000010.000000001";
    chain.settle(revenueId, [
      { account: CUSTOMER, amount: -200n },
      { account: RESEARCH, amount: 200n },
    ]);
    publish(chain, {
      jobId: JOB,
      eventType: "CUSTOMER_REVENUE",
      fromAccountId: CUSTOMER,
      toAccountId: RESEARCH,
      amountBaseUnits: "200",
      transactionId: revenueId,
      assetId: "0.0.0",
      paymentRail: "hedera",
      test: false,
    });

    const ledger = await buildLedger({
      mirror: chain.mirror(),
      topicId: "0.0.7",
      researchAccountId: RESEARCH,
      sinceSeconds: 0n,
    });
    expect(ledger.external).toMatchObject({ revenueTinybars: "200", jobs: 1 });
    expect(ledger.test).toMatchObject({ revenueTinybars: "0", jobs: 0 });
  });

  it("keeps explicitly configured builder-controlled payers in test totals", async () => {
    const chain = new FakeChain();
    const revenueId = "0.0.9009@1800000011.000000001";
    chain.settle(revenueId, [
      { account: BUILDER, amount: -200n },
      { account: RESEARCH, amount: 200n },
    ]);
    publish(chain, {
      jobId: JOB,
      eventType: "CUSTOMER_REVENUE",
      fromAccountId: BUILDER,
      toAccountId: RESEARCH,
      amountBaseUnits: "200",
      transactionId: revenueId,
      assetId: "0.0.0",
      paymentRail: "hedera",
      test: false,
    });

    const ledger = await buildLedger({
      mirror: chain.mirror(),
      topicId: "0.0.7",
      researchAccountId: RESEARCH,
      builderAccounts: new Set([BUILDER]),
      sinceSeconds: 0n,
    });
    expect(ledger.external).toMatchObject({ revenueTinybars: "0", jobs: 0 });
    expect(ledger.test).toMatchObject({ revenueTinybars: "200", jobs: 1 });
  });
});
