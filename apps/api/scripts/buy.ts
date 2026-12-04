/**
 * Buy one research brief from the OnlyAgents Research Agent on Hedera TESTNET.
 *
 *   pnpm buy <HBAR|SAUCE|PACK|USDC>
 *
 * Environment (shell or the repo's .env):
 *   BUYER_ACCOUNT_ID       your Hedera testnet account (ECDSA)
 *   BUYER_PRIVATE_KEY      its private key; used locally to sign, never sent or printed
 *   ENS_PARENT_NAME        e.g. onlyagents.eth; the agent is research.<parent> on Sepolia
 *   SEPOLIA_RPC_URL        any Sepolia RPC, used to read the agent's live ENS records
 *   BUYER_MAX_TINYBARS     optional price ceiling (default 200000000 = 2 HBAR)
 *
 * The client finds the agent's endpoint, Hedera account and payment terms in live
 * ENS records and refuses any challenge that differs. It pays at most once per run,
 * confirms the payment on the Mirror Node, and checks any refund there too.
 */
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createSepoliaClient, resolveAgent } from "@onlyagents/ens";
import {
  assertKeyControlsAccount,
  FileJournal,
  MirrorClient,
  parseEcdsaKey,
  payX402,
  TESTNET_MIRROR_URL,
  verifyHbarTransfer,
} from "@onlyagents/hedera";
import { z } from "zod";
import { ASSET_SYMBOLS, parseAsset } from "../src/market/assets.js";

const ENV_PATH = resolve(import.meta.dirname, "../../../.env");
const JOURNAL_PATH = resolve(import.meta.dirname, "../../../.data/buyer-payments.json");
const HASHSCAN = "https://hashscan.io/testnet";

/* eslint-disable no-console -- CLI output; never prints keys or payment headers */
const log = (line = "") => {
  console.log(line);
};

const envSchema = z.object({
  BUYER_ACCOUNT_ID: z.string().regex(/^0\.0\.\d+$/, "must look like 0.0.1234"),
  BUYER_PRIVATE_KEY: z.string().min(1),
  ENS_PARENT_NAME: z.string().regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/),
  SEPOLIA_RPC_URL: z.url(),
  BUYER_MAX_TINYBARS: z
    .string()
    .regex(/^\d+$/)
    .optional()
    .transform((v) => BigInt(v ?? "200000000")),
  HEDERA_MIRROR_NODE_URL: z.url().optional(),
});

const hbar = (tinybars: bigint | string) => {
  const t = BigInt(tinybars);
  return `${(t / 100_000_000n).toString()}.${(t % 100_000_000n).toString().padStart(8, "0")} HBAR`;
};
/** Micro-USD (integer) as dollars, without floating point. */
const usd = (micro: string) => {
  const m = BigInt(micro);
  return `$${(m / 1_000_000n).toString()}.${(m % 1_000_000n).toString().padStart(6, "0")}`;
};
const txLink = (consensusTimestamp: string) => `${HASHSCAN}/transaction/${consensusTimestamp}`;

function utcMidnightSeconds(): bigint {
  const now = new Date();
  return BigInt(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 1000);
}

const briefSchema = z.object({
  jobId: z.string(),
  brief: z.string(),
  attribution: z.string(),
  sources: z.array(z.string()),
  limitations: z.array(z.string()),
  evidence: z.object({
    dataPurchase: z
      .object({
        agentEnsName: z.string(),
        transactionId: z.string(),
        amountTinybars: z.string(),
        hashscan: z.string(),
      })
      .nullable(),
    inference: z
      .object({
        model: z.string(),
        inputTokens: z.number(),
        outputTokens: z.number(),
        costMicroUsd: z.string(),
      })
      .nullable(),
    status: z.string(),
  }),
});

const failureSchema = z.object({
  error: z.string(),
  detail: z.string().optional(),
  jobId: z.string().optional(),
  state: z.string().optional(),
  refund: z
    .object({
      transactionId: z.string(),
      consensusTimestamp: z.string(),
      amountTinybars: z.string(),
    })
    .nullable()
    .optional(),
});

async function main(): Promise<void> {
  if (existsSync(ENV_PATH)) process.loadEnvFile(ENV_PATH);
  const asset = parseAsset(process.argv[2] ?? null);
  if (!asset) throw new Error(`Usage: pnpm buy <${ASSET_SYMBOLS.join("|")}>`);
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(
      `Missing or invalid settings: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`,
    );
  }
  const env = parsed.data;
  const mirror = new MirrorClient({ baseUrl: env.HEDERA_MIRROR_NODE_URL ?? TESTNET_MIRROR_URL });

  // 1. Discover the agent from live ENS. No endpoint, no purchase.
  const agent = await resolveAgent(
    createSepoliaClient(env.SEPOLIA_RPC_URL),
    env.ENS_PARENT_NAME,
    "research",
    { requireEndpoint: true },
  );
  if (!agent.endpoint) throw new Error(`${agent.name} publishes no endpoint`);
  if (!agent.capabilities.includes("research-brief"))
    throw new Error(`${agent.name} does not advertise research-brief`);
  if (agent.hederaAccountId === env.BUYER_ACCOUNT_ID)
    throw new Error("The buyer account is the agent's own account; that would not be a purchase");
  log(`Agent     ${agent.name} (live ENS, Sepolia)`);
  log(`Endpoint  ${agent.endpoint.href}`);
  log(`Pays to   ${agent.hederaAccountId}, ${agent.payment.protocol} ${agent.payment.network}`);

  // 2. Check the key controls the account before signing anything.
  const key = parseEcdsaKey(env.BUYER_PRIVATE_KEY, "BUYER_PRIVATE_KEY");
  await assertKeyControlsAccount(mirror, env.BUYER_ACCOUNT_ID, key, "Buyer");

  // 3. Pay once, at most BUYER_MAX_TINYBARS, only to the ENS account.
  const base = agent.endpoint.href.endsWith("/") ? agent.endpoint.href : `${agent.endpoint.href}/`;
  const url = new URL(`brief?asset=${asset}`, base).href;
  log(
    `Buying   ${asset} brief, ceiling ${hbar(env.BUYER_MAX_TINYBARS)}. This takes about a minute.`,
  );
  const paid = await payX402({
    url,
    expected: {
      payTo: agent.hederaAccountId,
      asset: agent.payment.asset,
      maxAmountTinybars: env.BUYER_MAX_TINYBARS,
    },
    payer: { accountId: env.BUYER_ACCOUNT_ID, key },
    mirror,
    policy: {
      perRequestCapTinybars: env.BUYER_MAX_TINYBARS,
      dailyCapTinybars: env.BUYER_MAX_TINYBARS * 5n,
      minRetainedBalanceTinybars: 0n,
      allowedDestinations: new Set([agent.hederaAccountId]),
    },
    journal: new FileJournal(JOURNAL_PATH),
    idempotencyKey: `buy:${asset}:${randomUUID()}`,
    spentTodayTinybars: await mirror.getOutgoingTinybarsSince(
      env.BUYER_ACCOUNT_ID,
      utcMidnightSeconds(),
    ),
    timeoutMs: 240_000,
  });
  log();
  log(`Paid      ${hbar(paid.amountTinybars)} to ${paid.payTo}, confirmed on the Mirror Node`);
  log(`          ${txLink(paid.consensusTimestamp)}`);

  const body: unknown = await paid.response.json();
  if (!paid.response.ok) {
    const failure = failureSchema.parse(body);
    log();
    log(`The agent could not deliver: ${failure.detail ?? failure.error}`);
    if (failure.refund) {
      const tx = await mirror.getTransaction(failure.refund.transactionId);
      const check = tx
        ? verifyHbarTransfer(tx, {
            from: agent.hederaAccountId,
            to: env.BUYER_ACCOUNT_ID,
            amountTinybars: paid.amountTinybars,
          })
        : { ok: false as const, reason: "not found on the Mirror Node" };
      log(
        check.ok
          ? `Refunded  ${hbar(paid.amountTinybars)}, verified on the Mirror Node`
          : `Refund NOT verified: ${check.reason}`,
      );
      log(`          ${txLink(failure.refund.consensusTimestamp)}`);
    } else {
      log(
        `No refund was recorded (state ${failure.state ?? "unknown"}). Job ${failure.jobId ?? "?"}`,
      );
    }
    process.exitCode = 1;
    return;
  }

  const brief = briefSchema.parse(body);
  log();
  log(brief.brief);
  log();
  log(`Sources: ${brief.sources.join(", ")}`);
  log(brief.attribution);
  for (const limitation of brief.limitations) log(`- ${limitation}`);
  log();
  const { dataPurchase, inference } = brief.evidence;
  if (dataPurchase)
    log(
      `The agent paid ${dataPurchase.agentEnsName} ${hbar(dataPurchase.amountTinybars)} for the data: ${dataPurchase.hashscan}`,
    );
  if (inference)
    log(
      `Inference: ${inference.model}, ${String(inference.inputTokens)} in / ${String(inference.outputTokens)} out tokens, ${usd(inference.costMicroUsd)} at list price, billed off-chain in USD (not paid in HBAR)`,
    );
  log(`Job ${brief.jobId}: ${new URL(brief.evidence.status, agent.endpoint).href}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
