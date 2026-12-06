/**
 * OnlyAgents service entry point. Runs both agents' HTTP APIs, the ledger and the
 * public page. Fails closed at startup if live ENS records do not match the
 * accounts this process holds keys for.
 *
 *   node dist/main.js        (env from the process; a local .env is loaded if present)
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { GoogleGenAI } from "@google/genai";
import { createSepoliaClient, resolveAgent, type AgentRecords } from "@onlyagents/ens";
import {
  assertKeyControlsAccount,
  createTestnetClient,
  FileJournal,
  FileX402ReceiptStore,
  HBAR_ASSET,
  MirrorClient,
  parseEcdsaKey,
  payHbar,
  TESTNET_MIRROR_URL,
  X402Gate,
} from "@onlyagents/hedera";
import { loadEnv, requireEnv } from "@onlyagents/shared";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { createRoutes } from "./app.js";
import { HcsAuditLog } from "./audit-log.js";
import { MarketSources } from "./market/sources.js";
import { GeminiBriefWriter } from "./research/inference.js";
import { JobStore, ResearchService } from "./research/job.js";
import { createApiServer } from "./server.js";

/** Product decisions (see README "Product definition"). Integer tinybars. */
export const BRIEF_PRICE_TINYBARS = 200_000_000n; // 2 HBAR
export const DATA_PRICE_TINYBARS = 20_000_000n; // 0.2 HBAR
/** The Research Agent refuses a Data Agent quote above this. */
export const DATA_PRICE_CAP_TINYBARS = 30_000_000n;

/* eslint-disable no-console -- service log lines; never secrets or payment headers */
const log = (line: string) => {
  console.log(`${new Date().toISOString()} ${line}`);
};

function utcMidnightSeconds(): bigint {
  const now = new Date();
  return BigInt(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 1000);
}

function checkAgent(agent: AgentRecords, accountId: string, capability: string): void {
  const problems: string[] = [];
  if (agent.hederaAccountId !== accountId)
    problems.push("hedera-account does not match this service");
  if (agent.payment.asset !== HBAR_ASSET) problems.push("payment asset is not native HBAR");
  if (!(agent.capabilities as readonly string[]).includes(capability))
    problems.push(`missing ${capability}`);
  if (problems.length > 0) throw new Error(`ENS ${agent.name}: ${problems.join("; ")}`);
}

async function main(): Promise<void> {
  const envPath = resolve(import.meta.dirname, "../../../.env");
  if (existsSync(envPath)) process.loadEnvFile(envPath);
  const env = requireEnv(loadEnv(), [
    "SEPOLIA_RPC_URL",
    "ENS_PARENT_NAME",
    "HEDERA_RESEARCH_ACCOUNT_ID",
    "HEDERA_RESEARCH_PRIVATE_KEY",
    "HEDERA_DATA_ACCOUNT_ID",
    "HEDERA_HCS_TOPIC_ID",
    "HEDERA_OPERATOR_ID",
    "SPEND_CAP_PER_REQUEST_TINYBARS",
    "SPEND_CAP_DAILY_TINYBARS",
    "MIN_RETAINED_BALANCE_TINYBARS",
    "X402_FACILITATOR_URL",
    "LLM_API_KEY",
    "LLM_BILLING_TIER",
    "PUBLIC_BASE_URL",
    "LEDGER_START_SECONDS",
  ]);
  const base = env.PUBLIC_BASE_URL.replace(/\/+$/, "");
  const dataDir = resolve(env.DATA_DIR ?? resolve(import.meta.dirname, "../../../.data"));
  const mirror = new MirrorClient({ baseUrl: env.HEDERA_MIRROR_NODE_URL ?? TESTNET_MIRROR_URL });
  const sepolia = createSepoliaClient(env.SEPOLIA_RPC_URL);
  const parent = env.ENS_PARENT_NAME;
  const discover = (label: "research" | "data", requireEndpoint: boolean) =>
    resolveAgent(sepolia, parent, label, { requireEndpoint });

  // Fail closed: live ENS must name the accounts this service holds keys for.
  const [researchAgent, dataAgent] = await Promise.all([
    discover("research", false),
    discover("data", false),
  ]);
  checkAgent(researchAgent, env.HEDERA_RESEARCH_ACCOUNT_ID, "research-brief");
  checkAgent(dataAgent, env.HEDERA_DATA_ACCOUNT_ID, "market-data");
  const researchKey = parseEcdsaKey(env.HEDERA_RESEARCH_PRIVATE_KEY, "HEDERA_RESEARCH_PRIVATE_KEY");
  await assertKeyControlsAccount(
    mirror,
    env.HEDERA_RESEARCH_ACCOUNT_ID,
    researchKey,
    "Research Agent",
  );
  for (const [agent, path] of [
    [researchAgent, "/research"],
    [dataAgent, "/data"],
  ] as const) {
    if (agent.endpoint?.href.replace(/\/+$/, "") !== `${base}${path}`) {
      log(
        `WARNING ${agent.name} agent-endpoint[web] is ${agent.endpoint?.href ?? "unset"}, expected ${base}${path}; hiring fails closed until it matches`,
      );
    }
  }
  log(
    `ENS verified: ${researchAgent.name} -> ${researchAgent.hederaAccountId}, ${dataAgent.name} -> ${dataAgent.hederaAccountId}`,
  );

  const facilitator = new HTTPFacilitatorClient({ url: env.X402_FACILITATOR_URL });
  const receipts = new FileX402ReceiptStore(resolve(dataDir, "x402-receipts.json"));
  const [dataGate, researchGate] = await Promise.all([
    X402Gate.create({
      facilitator,
      mirror,
      receipts,
      payTo: dataAgent.hederaAccountId,
      priceTinybars: DATA_PRICE_TINYBARS,
      resource: {
        url: `${base}/data/snapshot`,
        description: "Market snapshot for one Hedera ecosystem token",
        mimeType: "application/json",
      },
    }),
    X402Gate.create({
      facilitator,
      mirror,
      receipts,
      payTo: researchAgent.hederaAccountId,
      priceTinybars: BRIEF_PRICE_TINYBARS,
      resource: {
        url: `${base}/research/brief`,
        description: "Market brief for one Hedera ecosystem token",
        mimeType: "application/json",
      },
    }),
  ]);

  const client = createTestnetClient(env.HEDERA_RESEARCH_ACCOUNT_ID, researchKey);
  const journal = new FileJournal(resolve(dataDir, "payments.json"));
  const jobs = new JobStore(resolve(dataDir, "jobs.json"));
  const spentToday = () =>
    mirror.getOutgoingTinybarsSince(env.HEDERA_RESEARCH_ACCOUNT_ID, utcMidnightSeconds());

  const research = new ResearchService({
    researchEnsName: researchAgent.name,
    researchAccount: { accountId: env.HEDERA_RESEARCH_ACCOUNT_ID, key: researchKey },
    discoverDataAgent: () => discover("data", true),
    mirror,
    dataPolicy: {
      perRequestCapTinybars: env.SPEND_CAP_PER_REQUEST_TINYBARS,
      dailyCapTinybars: env.SPEND_CAP_DAILY_TINYBARS,
      minRetainedBalanceTinybars: env.MIN_RETAINED_BALANCE_TINYBARS,
      allowedDestinations: new Set([env.HEDERA_DATA_ACCOUNT_ID]),
    },
    dataPriceCapTinybars: DATA_PRICE_CAP_TINYBARS,
    journal,
    writer: new GeminiBriefWriter(
      new GoogleGenAI({ apiKey: env.LLM_API_KEY }),
      env.LLM_BILLING_TIER,
    ),
    audit: new HcsAuditLog(client, mirror, env.HEDERA_HCS_TOPIC_ID, researchKey),
    jobs,
    builderAccounts: new Set([
      env.HEDERA_OPERATOR_ID,
      env.HEDERA_RESEARCH_ACCOUNT_ID,
      env.HEDERA_DATA_ACCOUNT_ID,
    ]),
    spentTodayTinybars: spentToday,
    refund: async (job) => {
      const amount = BigInt(job.customer.amountTinybars);
      const paid = await payHbar(
        client,
        mirror,
        {
          // A refund goes only to the account that paid, and never exceeds what it paid.
          perRequestCapTinybars: amount,
          dailyCapTinybars: env.SPEND_CAP_DAILY_TINYBARS + amount,
          minRetainedBalanceTinybars: 0n,
          allowedDestinations: new Set([job.customer.payer]),
        },
        journal,
        {
          idempotencyKey: `refund:${job.jobId}`,
          from: env.HEDERA_RESEARCH_ACCOUNT_ID,
          to: job.customer.payer,
          amountTinybars: amount,
          spentTodayTinybars: 0n,
          memo: `OnlyAgents refund ${job.jobId.slice(0, 8)}`,
        },
      );
      log(`refund ${job.jobId} -> ${job.customer.payer}: ${paid.transactionId}`);
      return { transactionId: paid.transactionId, consensusTimestamp: paid.consensusTimestamp };
    },
  });

  const routes = createRoutes({
    dataGate,
    researchGate,
    market: new MarketSources({ coingeckoDemoKey: env.DATA_SOURCE_API_KEY }),
    research,
    jobs,
    ledger: {
      mirror,
      topicId: env.HEDERA_HCS_TOPIC_ID,
      researchAccountId: env.HEDERA_RESEARCH_ACCOUNT_ID,
      builderAccounts: new Set([
        env.HEDERA_OPERATOR_ID,
        env.HEDERA_RESEARCH_ACCOUNT_ID,
        env.HEDERA_DATA_ACCOUNT_ID,
      ]),
      sinceSeconds: BigInt(env.LEDGER_START_SECONDS),
    },
    discover: async () => {
      const [r, d] = await Promise.all([discover("research", false), discover("data", false)]);
      return { research: r, data: d };
    },
    page: {
      briefPriceTinybars: BRIEF_PRICE_TINYBARS,
      dataPriceTinybars: DATA_PRICE_TINYBARS,
      topicId: env.HEDERA_HCS_TOPIC_ID,
      researchEnsName: researchAgent.name,
      dataEnsName: dataAgent.name,
      ...(env.WALLETCONNECT_PROJECT_ID
        ? { walletConnectProjectId: env.WALLETCONNECT_PROJECT_ID }
        : {}),
      mirrorNodeUrl: env.HEDERA_MIRROR_NODE_URL ?? TESTNET_MIRROR_URL,
      researchEndpointOrigin: new URL(base).origin,
    },
    checkoutAssets: {
      checkout: await readFile(resolve(import.meta.dirname, "browser/checkout.js"), "utf8"),
      wallet: await readFile(resolve(import.meta.dirname, "browser/wallet.js"), "utf8"),
    },
  });
  const port = Number(env.PORT ?? "8080");
  createApiServer(routes).listen(port, () => {
    log(`OnlyAgents listening on :${String(port)} (public ${base})`);
  });
}

main().catch((error: unknown) => {
  console.error(`Startup failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
