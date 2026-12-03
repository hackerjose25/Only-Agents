import {
  AccountCreateTransaction,
  Hbar,
  PrivateKey,
  TopicCreateTransaction,
  TopicMessageSubmitTransaction,
  TransactionId,
  TransferTransaction,
  type Client,
} from "@hiero-ledger/sdk";
import { encodeAuditEvent, type AuditEvent } from "./audit.js";
import type { PaymentJournal, PaymentRecord } from "./journal.js";
import type { MirrorClient, MirrorTransaction } from "./mirror.js";
import { checkSpend, SpendPolicyError, type SpendPolicy } from "./policy.js";
import { awaitSettlement, type SettlementOptions } from "./settlement.js";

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

export interface HbarPayment {
  /** One key means one payment: retrying with the same key never pays twice. */
  readonly idempotencyKey: string;
  readonly from: string;
  readonly to: string;
  readonly amountTinybars: bigint;
  readonly spentTodayTinybars: bigint;
  readonly memo: string;
}

/** Seconds a submitted transfer may wait for consensus (SDK default; network max is 180). */
export const TRANSFER_VALID_DURATION_SECONDS = 120;

export class PaymentError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "PaymentError";
  }
}

const stamp = () => new Date().toISOString();

function confirmRecord(
  journal: PaymentJournal,
  record: PaymentRecord,
  tx: MirrorTransaction,
): TransferResult {
  journal.put({
    ...record,
    state: "CONFIRMED",
    consensusTimestamp: tx.consensus_timestamp,
    chargedFeeTinybars: String(tx.charged_tx_fee),
    updatedAt: stamp(),
  });
  return {
    transactionId: record.transactionId,
    consensusTimestamp: tx.consensus_timestamp,
    chargedFeeTinybars: BigInt(tx.charged_tx_fee),
  };
}

function failRecord(journal: PaymentJournal, record: PaymentRecord, reason: string): never {
  journal.put({ ...record, state: "FAILED", failureReason: reason, updatedAt: stamp() });
  throw new PaymentError(`Transfer ${record.transactionId} failed: ${reason}`);
}

/**
 * Pay HBAR from `from` to `to`, at most once per idempotency key.
 *
 * Order of operations, so a crash at any point cannot cause a double payment:
 * 1. If the key is already journalled, reconcile it on the Mirror Node first:
 *    CONFIRMED returns the earlier result; FAILED stops; PENDING waits; only
 *    EXPIRED (it can no longer reach consensus) allows a new attempt.
 * 2. Check the spend policy.
 * 3. Fix the transaction ID and journal it as PENDING before submitting.
 * 4. Submit, then confirm on the Mirror Node, even if submission threw.
 *
 * The client's operator must be the `from` account. Confirmed only after the
 * Mirror Node shows SUCCESS with the exact amount credited.
 */
export async function payHbar(
  client: Client,
  mirror: MirrorClient,
  policy: SpendPolicy,
  journal: PaymentJournal,
  payment: HbarPayment,
  options: SettlementOptions = {},
): Promise<TransferResult> {
  const prior = journal.get(payment.idempotencyKey);
  let attempt = 1;
  if (prior) {
    if (
      prior.from !== payment.from ||
      prior.to !== payment.to ||
      prior.amountTinybars !== payment.amountTinybars.toString()
    ) {
      throw new PaymentError(
        `Idempotency key ${payment.idempotencyKey} was used for a different payment`,
      );
    }
    if (prior.state === "CONFIRMED") {
      if (prior.consensusTimestamp === undefined || prior.chargedFeeTinybars === undefined) {
        throw new PaymentError(`Journal entry ${prior.key} is CONFIRMED but incomplete`);
      }
      return {
        transactionId: prior.transactionId,
        consensusTimestamp: prior.consensusTimestamp,
        chargedFeeTinybars: BigInt(prior.chargedFeeTinybars),
      };
    }
    if (prior.state === "FAILED") {
      throw new PaymentError(
        `Payment ${prior.key} already failed (${prior.failureReason ?? "unknown"}); use a new key`,
      );
    }
    if (prior.state === "PENDING") {
      const settlement = await awaitSettlement(mirror, prior, options);
      if (settlement.status === "CONFIRMED") return confirmRecord(journal, prior, settlement.tx);
      if (settlement.status === "FAILED") failRecord(journal, prior, settlement.reason);
      journal.put({ ...prior, state: "EXPIRED", updatedAt: stamp() });
    }
    attempt = prior.attempt + 1;
  }

  const payer = await mirror.getAccount(payment.from);
  if (!payer) throw new PaymentError(`Payer ${payment.from} not found`);
  const decision = checkSpend(policy, {
    destination: payment.to,
    amountTinybars: payment.amountTinybars,
    spentTodayTinybars: payment.spentTodayTinybars,
    balanceTinybars: BigInt(payer.balance.balance),
  });
  if (!decision.allowed) throw new SpendPolicyError(decision.reason);

  const transactionId = TransactionId.generate(payment.from);
  if (!transactionId.validStart) throw new PaymentError("Generated transaction ID has no start");
  const record: PaymentRecord = {
    key: payment.idempotencyKey,
    state: "PENDING",
    from: payment.from,
    to: payment.to,
    amountTinybars: payment.amountTinybars.toString(),
    memo: payment.memo,
    transactionId: transactionId.toString(),
    expiresAtMs:
      transactionId.validStart.toDate().getTime() + TRANSFER_VALID_DURATION_SECONDS * 1000,
    attempt,
    updatedAt: stamp(),
  };
  journal.put(record);

  let submitError: unknown;
  try {
    const response = await new TransferTransaction()
      .setTransactionId(transactionId)
      .setTransactionValidDuration(TRANSFER_VALID_DURATION_SECONDS)
      .addHbarTransfer(payment.from, Hbar.fromTinybars((-payment.amountTinybars).toString()))
      .addHbarTransfer(payment.to, Hbar.fromTinybars(payment.amountTinybars.toString()))
      .setTransactionMemo(payment.memo)
      .execute(client);
    await response.getReceipt(client);
  } catch (error) {
    // Submission may have reached consensus even though we got an error; the Mirror
    // Node decides. Keep the error to report if the transaction never settles.
    submitError = error;
  }

  const settlement = await awaitSettlement(mirror, record, options);
  if (settlement.status === "CONFIRMED") return confirmRecord(journal, record, settlement.tx);
  if (settlement.status === "FAILED") failRecord(journal, record, settlement.reason);
  journal.put({ ...record, state: "EXPIRED", updatedAt: stamp() });
  throw new PaymentError(
    `Transfer ${record.transactionId} never reached consensus; retrying with the same key is safe`,
    { cause: submitError },
  );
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
