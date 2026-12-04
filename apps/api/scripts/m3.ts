/**
 * M3 x402 payment proof on Hedera TESTNET.
 *
 *   pnpm m3 supported   read-only: the facilitator's live /supported kinds for hedera
 *   pnpm m3 proof       local paid endpoint + one real 0.01 HBAR x402 payment, verified
 *
 * The proof's payer is the BUILDER's operator account. This is a test payment:
 * it is not customer revenue and is labelled `test: true` in the HCS event.
 *
 * The seller's payee account and payment preference come from live ENS records
 * (research.<ENS_PARENT_NAME>); the buyer refuses any challenge that differs.
 * Private keys and payment headers are never printed.
 */
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import {
  AccountId,
  Client,
  Hbar,
  PrivateKey,
  Timestamp,
  TransactionId,
  TransferTransaction,
} from "@hiero-ledger/sdk";
import { createSepoliaClient, resolveAgent } from "@onlyagents/ens";
import {
  assertKeyControlsAccount,
  createPaymentHeader,
  createTestnetClient,
  FileX402ReceiptStore,
  HBAR_ASSET,
  MirrorClient,
  parseEcdsaKey,
  publishAuditEvent,
  readPaymentChallenge,
  readPaymentResponse,
  TESTNET_MIRROR_URL,
  verifyHbarTransfer,
  X402_NETWORK,
  X402Gate,
} from "@onlyagents/hedera";
import { loadEnv, requireEnv } from "@onlyagents/shared";
import { encodePaymentSignatureHeader } from "@x402/core/http";
import { HTTPFacilitatorClient } from "@x402/core/server";
import type { PaymentRequired, PaymentRequirements } from "@x402/core/types";
import { createApiServer } from "../src/server.js";

const ENV_PATH = resolve(import.meta.dirname, "../../../.env");
const RECEIPTS_PATH = resolve(import.meta.dirname, "../../../.data/x402-receipts.json");
const HASHSCAN = "https://hashscan.io/testnet";
/** M3 test price, 0.01 HBAR. Not the product price (still TBD in README). */
const PROOF_PRICE_TINYBARS = 1_000_000n;
const PORT = 4402;
const PAID_PATH = "/v1/x402-proof";

/* eslint-disable no-console -- CLI output; never prints secrets or payment headers */
const log = (line: string) => {
  console.log(line);
};

function check(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(`M3 check failed: ${message}`);
}

async function expectRejected(response: Response, reason: string): Promise<void> {
  const body = (await response.json()) as { error?: string; detail?: string };
  check(response.status === 402, `expected 402 for ${reason}, got ${String(response.status)}`);
  check(body.error === reason, `expected reason ${reason}, got ${String(body.error)}`);
  log(`  refused as expected: ${reason} (${String(body.detail)})`);
}

/** A correctly signed payment whose validity window started 10 minutes ago. */
async function expiredPaymentHeader(
  payer: { accountId: string; key: PrivateKey },
  paymentRequired: PaymentRequired,
  requirements: PaymentRequirements,
): Promise<string> {
  const feePayer = requirements.extra["feePayer"];
  check(typeof feePayer === "string", "challenge has a fee payer");
  const amount = BigInt(requirements.amount);
  const client = Client.forTestnet();
  try {
    const tx = new TransferTransaction()
      .addHbarTransfer(
        AccountId.fromString(payer.accountId),
        Hbar.fromTinybars((-amount).toString()),
      )
      .addHbarTransfer(
        AccountId.fromString(requirements.payTo),
        Hbar.fromTinybars(amount.toString()),
      )
      .setTransactionId(
        TransactionId.withValidStart(
          AccountId.fromString(feePayer),
          Timestamp.fromDate(new Date(Date.now() - 600_000)),
        ),
      )
      .freezeWith(client);
    const signed = await tx.sign(payer.key);
    return encodePaymentSignatureHeader({
      x402Version: 2,
      resource: paymentRequired.resource,
      accepted: requirements,
      payload: { transaction: Buffer.from(signed.toBytes()).toString("base64") },
    });
  } finally {
    client.close();
  }
}

async function main(): Promise<void> {
  process.loadEnvFile(ENV_PATH);
  const env = requireEnv(loadEnv(), ["X402_FACILITATOR_URL"]);
  const facilitator = new HTTPFacilitatorClient({ url: env.X402_FACILITATOR_URL });
  const command = process.argv[2];

  if (command === "supported") {
    const supported = await facilitator.getSupported();
    const kinds = supported.kinds.filter((k) => k.network.startsWith("hedera:"));
    log(`Facilitator ${env.X402_FACILITATOR_URL}`);
    for (const k of kinds) log(`  ${JSON.stringify(k)}`);
    if (kinds.length === 0) log("  no Hedera kinds offered");
    return;
  }
  if (command !== "proof") {
    log("Usage: pnpm m3 <supported|proof>");
    process.exitCode = 1;
    return;
  }

  const e = requireEnv(env, [
    "SEPOLIA_RPC_URL",
    "ENS_PARENT_NAME",
    "HEDERA_OPERATOR_ID",
    "HEDERA_OPERATOR_KEY",
    "HEDERA_RESEARCH_ACCOUNT_ID",
    "HEDERA_RESEARCH_PRIVATE_KEY",
    "HEDERA_HCS_TOPIC_ID",
    "SPEND_CAP_PER_REQUEST_TINYBARS",
  ]);
  const mirror = new MirrorClient({ baseUrl: e.HEDERA_MIRROR_NODE_URL ?? TESTNET_MIRROR_URL });

  // 1. Seller identity from live ENS. No fallback: any mismatch stops here.
  const ensName = `research.${e.ENS_PARENT_NAME}`;
  const agent = await resolveAgent(
    createSepoliaClient(e.SEPOLIA_RPC_URL),
    e.ENS_PARENT_NAME,
    "research",
    {
      requireEndpoint: false, // agent-endpoint[web] is set once the API is deployed (M8)
    },
  );
  log(`ENS ${ensName}: hedera ${agent.hederaAccountId}, payment ${JSON.stringify(agent.payment)}`);
  check(agent.capabilities.includes("research-brief"), "ENS capabilities include research-brief");
  check(
    agent.hederaAccountId === e.HEDERA_RESEARCH_ACCOUNT_ID,
    "ENS account matches this seller's account",
  );
  // protocol x402, scheme exact and network hedera:testnet are enforced by the ENS record parser.
  check(agent.payment.asset === HBAR_ASSET, "ENS payment asset is native HBAR (0.0.0)");

  const payer = {
    accountId: e.HEDERA_OPERATOR_ID,
    key: parseEcdsaKey(e.HEDERA_OPERATOR_KEY, "HEDERA_OPERATOR_KEY"),
  };
  await assertKeyControlsAccount(mirror, payer.accountId, payer.key, "builder test payer");
  check(
    PROOF_PRICE_TINYBARS <= e.SPEND_CAP_PER_REQUEST_TINYBARS,
    "proof price within per-request cap",
  );

  // 2. Seller: paid endpoint behind the x402 gate.
  const baseUrl = `http://127.0.0.1:${String(PORT)}`;
  const gate = await X402Gate.create({
    facilitator,
    mirror,
    receipts: new FileX402ReceiptStore(RECEIPTS_PATH),
    payTo: agent.hederaAccountId,
    priceTinybars: PROOF_PRICE_TINYBARS,
    resource: {
      url: `${baseUrl}${PAID_PATH}`,
      description: "OnlyAgents M3 x402 payment proof (test resource)",
      mimeType: "application/json",
    },
  });
  log(
    `Facilitator ${env.X402_FACILITATOR_URL}: fee payer ${String(gate.requirements.extra["feePayer"])}`,
  );
  const server = createApiServer([
    {
      method: "GET",
      path: PAID_PATH,
      handle: async (req) => {
        const outcome = await gate.handle(req.header("payment-signature"));
        switch (outcome.kind) {
          case "paid":
            return {
              status: 200,
              headers: outcome.headers,
              json: { resource: "x402-proof", test: true, paidWith: outcome.receipt.transactionId },
            };
          case "unavailable":
            return { status: 503, json: { error: "payment_service_unavailable" } };
          case "rejected":
            return {
              status: 402,
              headers: outcome.headers,
              json: { ...outcome.body, detail: outcome.detail },
            };
          case "payment-required":
            return { status: 402, headers: outcome.headers, json: outcome.body };
        }
      },
    },
  ]);
  await new Promise<void>((done) => server.listen(PORT, "127.0.0.1", done));

  try {
    const url = `${baseUrl}${PAID_PATH}`;
    const expected = {
      payTo: agent.hederaAccountId,
      asset: agent.payment.asset,
      maxAmountTinybars: e.SPEND_CAP_PER_REQUEST_TINYBARS,
    };

    // 3. Buyer: unpaid request, challenge checked against ENS.
    log("Unpaid request:");
    const { paymentRequired, requirements } = readPaymentChallenge(await fetch(url), expected);
    log(
      `  402: ${requirements.amount} tinybars of ${requirements.asset} to ${requirements.payTo} on ${requirements.network}`,
    );

    // 4. Rejected: signed by a key that does not control the payer account. The facilitator must refuse.
    log("Payment signed by the wrong key:");
    const wrongKey = await createPaymentHeader(
      { accountId: payer.accountId, key: PrivateKey.generateECDSA() },
      paymentRequired,
      requirements,
    );
    await expectRejected(
      await fetch(url, { headers: { "PAYMENT-SIGNATURE": wrongKey } }),
      "verify_failed",
    );

    // 5. Expired: validity window already passed.
    log("Expired payment:");
    const expired = await expiredPaymentHeader(payer, paymentRequired, requirements);
    await expectRejected(
      await fetch(url, { headers: { "PAYMENT-SIGNATURE": expired } }),
      "expired",
    );

    // 6. Real payment.
    log("Paid request:");
    const header = await createPaymentHeader(payer, paymentRequired, requirements);
    const paid = await fetch(url, { headers: { "PAYMENT-SIGNATURE": header } });
    const body = (await paid.json()) as { paidWith?: string };
    check(
      paid.status === 200,
      `paid request returned ${String(paid.status)}: ${JSON.stringify(body)}`,
    );
    const settle = readPaymentResponse(paid);
    check(
      settle?.success === true && settle.transaction === body.paidWith,
      "PAYMENT-RESPONSE matches resource",
    );
    const transactionId = settle.transaction;

    // Buyer's own independent check; the seller's word is not proof.
    const tx = await mirror.waitFor(() => mirror.getTransaction(transactionId));
    const verified = verifyHbarTransfer(tx, {
      from: payer.accountId,
      to: agent.hederaAccountId,
      amountTinybars: PROOF_PRICE_TINYBARS,
    });
    check(verified.ok, `buyer Mirror Node check: ${verified.ok ? "" : verified.reason}`);
    log(`  200: paid with ${transactionId}`);
    log(
      `  Mirror Node: ${tx.result}, consensus ${tx.consensus_timestamp}, fee ${String(tx.charged_tx_fee)} tinybars`,
    );
    log(`  ${HASHSCAN}/transaction/${tx.consensus_timestamp}`);

    // 7. Replay: same payment again.
    log("Replayed payment:");
    await expectRejected(
      await fetch(url, { headers: { "PAYMENT-SIGNATURE": header } }),
      "replayed",
    );

    // 8. Audit event (test, not revenue).
    const client = createTestnetClient(
      e.HEDERA_RESEARCH_ACCOUNT_ID,
      parseEcdsaKey(e.HEDERA_RESEARCH_PRIVATE_KEY, "HEDERA_RESEARCH_PRIVATE_KEY"),
    );
    try {
      const event = await publishAuditEvent(
        client,
        mirror,
        e.HEDERA_HCS_TOPIC_ID,
        parseEcdsaKey(e.HEDERA_RESEARCH_PRIVATE_KEY, "HEDERA_RESEARCH_PRIVATE_KEY"),
        {
          v: 1,
          eventId: randomUUID(),
          eventType: "TEST_TRANSFER",
          occurredAt: new Date().toISOString(),
          network: X402_NETWORK,
          agentEnsName: ensName,
          fromAccountId: payer.accountId,
          toAccountId: agent.hederaAccountId,
          amountBaseUnits: PROOF_PRICE_TINYBARS.toString(),
          assetId: HBAR_ASSET,
          transactionId,
          paymentRail: "hedera",
          test: true,
        },
      );
      log(
        `HCS event: topic ${e.HEDERA_HCS_TOPIC_ID} sequence ${event.sequenceNumber.toString()}, tx ${event.transactionId}`,
      );
    } finally {
      client.close();
    }
    log("M3 proof complete.");
  } finally {
    await new Promise<void>((done) =>
      server.close(() => {
        done();
      }),
    );
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
