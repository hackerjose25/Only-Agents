import {
  AccountCreateTransaction,
  Hbar,
  PrivateKey,
  TopicCreateTransaction,
  TopicMessageSubmitTransaction,
  TransferTransaction,
  type Client,
} from "@hiero-ledger/sdk";
import { encodeAuditEvent, type AuditEvent } from "./audit.js";
import { verifyHbarTransfer, type MirrorClient } from "./mirror.js";
import { checkSpend, SpendPolicyError, type SpendPolicy } from "./policy.js";

/**
 * Signing operations. These run only in server-side code with keys from the
 * local environment. Each one confirms the result on the Mirror Node before
 * reporting success.
 */

export interface CreatedAccount {
  readonly accountId: string;
  readonly privateKey: PrivateKey;
  readonly transactionId: string;
}

/** Create a new ECDSA account funded from the client's operator account. */
export async function createAccount(
  client: Client,
  mirror: MirrorClient,
  initialBalanceTinybars: bigint,
  memo: string,
): Promise<CreatedAccount> {
  const privateKey = PrivateKey.generateECDSA();
  const response = await new AccountCreateTransaction()
    .setKeyWithoutAlias(privateKey.publicKey)
    .setInitialBalance(Hbar.fromTinybars(initialBalanceTinybars.toString()))
    .setAccountMemo(memo)
    .execute(client);
  const receipt = await response.getReceipt(client);
  if (!receipt.accountId) throw new Error("Account creation returned no account ID");
  const accountId = receipt.accountId.toString();
  const transactionId = response.transactionId.toString();
  const tx = await mirror.waitFor(() => mirror.getTransaction(transactionId));
  if (tx.result !== "SUCCESS") throw new Error(`Account creation result: ${tx.result}`);
  return { accountId, privateKey, transactionId };
}

export interface TransferResult {
  readonly transactionId: string;
  readonly consensusTimestamp: string;
  readonly chargedFeeTinybars: bigint;
}

/**
 * Pay HBAR from `from` to `to` after the spend policy approves it. The client's
 * operator must be the `from` account. Confirmed only after the Mirror Node shows
 * SUCCESS with the exact amount credited.
 */
export async function payHbar(
  client: Client,
  mirror: MirrorClient,
  policy: SpendPolicy,
  payment: {
    readonly from: string;
    readonly to: string;
    readonly amountTinybars: bigint;
    readonly spentTodayTinybars: bigint;
    readonly memo: string;
  },
): Promise<TransferResult> {
  const payer = await mirror.getAccount(payment.from);
  if (!payer) throw new Error(`Payer ${payment.from} not found`);
  const decision = checkSpend(policy, {
    destination: payment.to,
    amountTinybars: payment.amountTinybars,
    spentTodayTinybars: payment.spentTodayTinybars,
    balanceTinybars: BigInt(payer.balance.balance),
  });
  if (!decision.allowed) throw new SpendPolicyError(decision.reason);

  const response = await new TransferTransaction()
    .addHbarTransfer(payment.from, Hbar.fromTinybars((-payment.amountTinybars).toString()))
    .addHbarTransfer(payment.to, Hbar.fromTinybars(payment.amountTinybars.toString()))
    .setTransactionMemo(payment.memo)
    .execute(client);
  await response.getReceipt(client);
  const transactionId = response.transactionId.toString();

  const tx = await mirror.waitFor(() => mirror.getTransaction(transactionId));
  const check = verifyHbarTransfer(tx, payment);
  if (!check.ok) throw new Error(`Transfer ${transactionId} not confirmed: ${check.reason}`);
  return {
    transactionId,
    consensusTimestamp: tx.consensus_timestamp,
    chargedFeeTinybars: BigInt(tx.charged_tx_fee),
  };
}

/** Create the audit topic. Only `submitKey` may post; only `adminKey` may change it. */
export async function createAuditTopic(
  client: Client,
  mirror: MirrorClient,
  adminKey: PrivateKey,
  submitKey: PrivateKey,
  memo: string,
): Promise<{ readonly topicId: string; readonly transactionId: string }> {
  const tx = await new TopicCreateTransaction()
    .setTopicMemo(memo)
    .setAdminKey(adminKey.publicKey)
    .setSubmitKey(submitKey.publicKey)
    .freezeWith(client)
    .sign(adminKey);
  const response = await tx.execute(client);
  const receipt = await response.getReceipt(client);
  if (!receipt.topicId) throw new Error("Topic creation returned no topic ID");
  const transactionId = response.transactionId.toString();
  const mirrorTx = await mirror.waitFor(() => mirror.getTransaction(transactionId));
  if (mirrorTx.result !== "SUCCESS") throw new Error(`Topic creation result: ${mirrorTx.result}`);
  return { topicId: receipt.topicId.toString(), transactionId };
}

export interface PublishedEvent {
  readonly transactionId: string;
  readonly sequenceNumber: bigint;
  readonly consensusTimestamp: string;
}

/** Publish an audit event and confirm the Mirror Node returns the same bytes. */
export async function publishAuditEvent(
  client: Client,
  mirror: MirrorClient,
  topicId: string,
  submitKey: PrivateKey,
  event: AuditEvent,
): Promise<PublishedEvent> {
  const message = encodeAuditEvent(event);
  const tx = await new TopicMessageSubmitTransaction()
    .setTopicId(topicId)
    .setMessage(message)
    .freezeWith(client)
    .sign(submitKey);
  const response = await tx.execute(client);
  const receipt = await response.getReceipt(client);
  if (receipt.topicSequenceNumber === null) throw new Error("HCS receipt had no sequence number");
  const sequenceNumber = BigInt(receipt.topicSequenceNumber.toString());

  const stored = await mirror.waitFor(() => mirror.getTopicMessage(topicId, sequenceNumber));
  if (Buffer.from(stored.message, "base64").toString("utf8") !== message) {
    throw new Error(
      `HCS message ${topicId}#${sequenceNumber.toString()} does not match what was sent`,
    );
  }
  return {
    transactionId: response.transactionId.toString(),
    sequenceNumber,
    consensusTimestamp: stored.consensus_timestamp,
  };
}
