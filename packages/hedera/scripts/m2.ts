/**
 * M2 setup and proof on Hedera TESTNET.
 *
 *   pnpm m2 check-operator    read-only: confirm the operator key controls the operator account
 *   pnpm m2 create-accounts   create Research and Data Agent accounts, save IDs/keys to .env
 *   pnpm m2 create-topic      create the HCS audit topic, save its ID to .env
 *   pnpm m2 proof             Research -> Data test transfer + HCS test event, both verified
 *
 * Private keys are read from and written to the local .env only. They are never printed.
 */
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadEnv, requireEnv } from "@onlyagents/shared";
import {
  assertKeyControlsAccount,
  createAccount,
  createAuditTopic,
  createTestnetClient,
  FileJournal,
  MirrorClient,
  parseEcdsaKey,
  payHbar,
  publishAuditEvent,
  TESTNET_MIRROR_URL,
} from "../src/index.js";

const ENV_PATH = resolve(import.meta.dirname, "../../../.env");
const HASHSCAN = "https://hashscan.io/testnet";
const JOURNAL_PATH = resolve(import.meta.dirname, "../../../.data/payments.json");

/* eslint-disable no-console -- CLI output; never prints secrets */
const log = (line: string) => {
  console.log(line);
};

/** Set KEY=value in .env only if the key is currently empty. Never overwrites. */
function saveToEnv(values: Record<string, string>): void {
  let text = readFileSync(ENV_PATH, "utf8");
  for (const [key, value] of Object.entries(values)) {
    const line = new RegExp(`^${key}=(.*)$`, "m");
    const match = line.exec(text);
    if (match?.[1]?.trim())
      throw new Error(`${key} already has a value in .env; refusing to overwrite`);
    text = match ? text.replace(line, `${key}=${value}`) : `${text.trimEnd()}\n${key}=${value}\n`;
  }
  writeFileSync(ENV_PATH, text, "utf8");
}

function utcMidnightSeconds(): bigint {
  const now = new Date();
  return BigInt(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 1000);
}

async function main(): Promise<void> {
  process.loadEnvFile(ENV_PATH);
  const env = loadEnv();
  const mirror = new MirrorClient({ baseUrl: env.HEDERA_MIRROR_NODE_URL ?? TESTNET_MIRROR_URL });
  const base = requireEnv(env, ["HEDERA_OPERATOR_ID", "HEDERA_OPERATOR_KEY"]);
  const operatorKey = parseEcdsaKey(base.HEDERA_OPERATOR_KEY, "HEDERA_OPERATOR_KEY");
  await assertKeyControlsAccount(mirror, base.HEDERA_OPERATOR_ID, operatorKey, "Operator");

  const command = process.argv[2];
  switch (command) {
    case "check-operator": {
      const account = await mirror.getAccount(base.HEDERA_OPERATOR_ID);
      log(
        `Operator ${base.HEDERA_OPERATOR_ID}: key matches, balance ${String(account?.balance.balance)} tinybars`,
      );
      return;
    }

    case "create-accounts": {
      if (env.HEDERA_RESEARCH_ACCOUNT_ID || env.HEDERA_DATA_ACCOUNT_ID) {
        throw new Error("Agent accounts already set in .env; refusing to create duplicates");
      }
      const client = createTestnetClient(base.HEDERA_OPERATOR_ID, operatorKey);
      try {
        const research = await createAccount(
          client,
          mirror,
          50n * 100_000_000n,
          "OnlyAgents Research Agent (testnet)",
        );
        saveToEnv({
          HEDERA_RESEARCH_ACCOUNT_ID: research.accountId,
          HEDERA_RESEARCH_PRIVATE_KEY: research.privateKey.toStringRaw(),
        });
        log(
          `Research Agent ${research.accountId} created (50 HBAR)  ${HASHSCAN}/account/${research.accountId}`,
        );
        const data = await createAccount(
          client,
          mirror,
          5n * 100_000_000n,
          "OnlyAgents Data Agent (testnet)",
        );
        saveToEnv({
          HEDERA_DATA_ACCOUNT_ID: data.accountId,
          HEDERA_DATA_PRIVATE_KEY: data.privateKey.toStringRaw(),
        });
        log(
          `Data Agent     ${data.accountId} created (5 HBAR)   ${HASHSCAN}/account/${data.accountId}`,
        );
        log("Keys saved to .env (not printed).");
      } finally {
        client.close();
      }
      return;
    }

    case "create-topic": {
      const e = requireEnv(env, ["HEDERA_RESEARCH_ACCOUNT_ID", "HEDERA_RESEARCH_PRIVATE_KEY"]);
      if (env.HEDERA_HCS_TOPIC_ID)
        throw new Error("HEDERA_HCS_TOPIC_ID already set; refusing to create another");
      const researchKey = parseEcdsaKey(
        e.HEDERA_RESEARCH_PRIVATE_KEY,
        "HEDERA_RESEARCH_PRIVATE_KEY",
      );
      await assertKeyControlsAccount(
        mirror,
        e.HEDERA_RESEARCH_ACCOUNT_ID,
        researchKey,
        "Research Agent",
      );
      const client = createTestnetClient(base.HEDERA_OPERATOR_ID, operatorKey);
      try {
        const topic = await createAuditTopic(
          client,
          mirror,
          operatorKey,
          researchKey,
          "OnlyAgents audit log (testnet)",
        );
        saveToEnv({ HEDERA_HCS_TOPIC_ID: topic.topicId });
        log(`Audit topic ${topic.topicId} created (admin: operator, submit: Research Agent)`);
        log(`  ${HASHSCAN}/topic/${topic.topicId}`);
      } finally {
        client.close();
      }
      return;
    }

    case "proof": {
      const e = requireEnv(env, [
        "HEDERA_RESEARCH_ACCOUNT_ID",
        "HEDERA_RESEARCH_PRIVATE_KEY",
        "HEDERA_DATA_ACCOUNT_ID",
        "HEDERA_HCS_TOPIC_ID",
        "SPEND_CAP_PER_REQUEST_TINYBARS",
        "SPEND_CAP_DAILY_TINYBARS",
        "MIN_RETAINED_BALANCE_TINYBARS",
      ]);
      const researchKey = parseEcdsaKey(
        e.HEDERA_RESEARCH_PRIVATE_KEY,
        "HEDERA_RESEARCH_PRIVATE_KEY",
      );
      await assertKeyControlsAccount(
        mirror,
        e.HEDERA_RESEARCH_ACCOUNT_ID,
        researchKey,
        "Research Agent",
      );
      const client = createTestnetClient(e.HEDERA_RESEARCH_ACCOUNT_ID, researchKey);
      try {
        const amountTinybars = 10_000_000n; // 0.1 HBAR test payment
        const spentToday = await mirror.getOutgoingTinybarsSince(
          e.HEDERA_RESEARCH_ACCOUNT_ID,
          utcMidnightSeconds(),
        );
        const transfer = await payHbar(
          client,
          mirror,
          {
            perRequestCapTinybars: e.SPEND_CAP_PER_REQUEST_TINYBARS,
            dailyCapTinybars: e.SPEND_CAP_DAILY_TINYBARS,
            minRetainedBalanceTinybars: e.MIN_RETAINED_BALANCE_TINYBARS,
            allowedDestinations: new Set([e.HEDERA_DATA_ACCOUNT_ID]),
          },
          new FileJournal(JOURNAL_PATH),
          {
            // One proof payment per UTC day; rerunning after a crash resumes it instead of paying twice.
            idempotencyKey: `m2-proof-${new Date().toISOString().slice(0, 10)}`,
            from: e.HEDERA_RESEARCH_ACCOUNT_ID,
            to: e.HEDERA_DATA_ACCOUNT_ID,
            amountTinybars,
            spentTodayTinybars: spentToday,
            memo: "OnlyAgents M2 test transfer",
          },
        );
        log(`Transfer confirmed on Mirror Node: ${transfer.transactionId}`);
        log(
          `  0.1 HBAR ${e.HEDERA_RESEARCH_ACCOUNT_ID} -> ${e.HEDERA_DATA_ACCOUNT_ID}, fee ${transfer.chargedFeeTinybars.toString()} tinybars`,
        );
        log(
          `  consensus ${transfer.consensusTimestamp}  ${HASHSCAN}/transaction/${transfer.consensusTimestamp}`,
        );

        const event = await publishAuditEvent(client, mirror, e.HEDERA_HCS_TOPIC_ID, researchKey, {
          v: 1,
          eventId: randomUUID(),
          eventType: "TEST_TRANSFER",
          occurredAt: new Date().toISOString(),
          network: "hedera:testnet",
          fromAccountId: e.HEDERA_RESEARCH_ACCOUNT_ID,
          toAccountId: e.HEDERA_DATA_ACCOUNT_ID,
          amountBaseUnits: amountTinybars.toString(),
          assetId: "HBAR",
          transactionId: transfer.transactionId,
          paymentRail: "hedera",
          test: true,
        });
        log(
          `HCS event confirmed: topic ${e.HEDERA_HCS_TOPIC_ID} sequence ${event.sequenceNumber.toString()}`,
        );
        log(
          `  tx ${event.transactionId}, consensus ${event.consensusTimestamp}  ${HASHSCAN}/topic/${e.HEDERA_HCS_TOPIC_ID}`,
        );
      } finally {
        client.close();
      }
      return;
    }

    default:
      throw new Error("Usage: pnpm m2 <check-operator|create-accounts|create-topic|proof>");
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? `${error.name}: ${error.message}` : "Unknown error");
  process.exitCode = 1;
});
