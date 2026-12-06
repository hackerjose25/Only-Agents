import {
  DAppConnector,
  HederaChainId,
  HederaJsonRpcMethod,
} from "@hashgraph/hedera-wallet-connect";
import { proto } from "@hiero-ledger/proto";
import {
  AccountId,
  Hbar,
  LedgerId,
  Transaction,
  TransactionId,
  TransferTransaction,
} from "@hiero-ledger/sdk";
import { decodePaymentSignatureHeader, encodePaymentSignatureHeader } from "@x402/core/http";
import type { PaymentPayload, PaymentRequired, PaymentRequirements } from "@x402/core/types";
import { ExactHederaScheme } from "@x402/hedera/exact/client";

type WalletSigner = DAppConnector["signers"][number];
let connector: DAppConnector | undefined;
let connectorInitialization: Promise<void> | undefined;

function createConnector(projectId: string): DAppConnector {
  if (!projectId) throw new Error("Browser wallet checkout is not configured");
  return new DAppConnector(
    {
      name: "OnlyAgents",
      description: "Research briefs with verified Hedera testnet payments",
      url: window.location.origin,
      icons: [],
    },
    LedgerId.TESTNET,
    projectId,
    [HederaJsonRpcMethod.SignTransaction],
    [],
    [HederaChainId.Testnet],
    "error",
  );
}

export async function connectWallet(projectId: string): Promise<DAppConnector["signers"]> {
  connector ??= createConnector(projectId);
  const activeConnector = connector;
  if (!connectorInitialization) {
    connectorInitialization = activeConnector
      .init({ logger: "error" })
      .then(() => {
        if (!activeConnector.walletConnectClient) {
          throw new Error("WalletConnect could not initialize");
        }
      })
      .catch((error: unknown) => {
        connectorInitialization = undefined;
        connector = undefined;
        throw error;
      });
  }
  await connectorInitialization;
  const testnetSigners = () =>
    activeConnector.signers.filter(
      (signer) => signer.getLedgerId().toString() === LedgerId.TESTNET.toString(),
    );
  if (testnetSigners().length === 0) await activeConnector.openModal(undefined, true);
  const signers = testnetSigners();
  if (signers.length === 0) throw new Error("No Hedera testnet account was connected");
  return signers;
}

function encodeBytes(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function assertExactHbarTransfer(
  transaction: TransferTransaction,
  payer: string,
  payTo: string,
  amount: bigint,
  feePayer: string,
): void {
  if (transaction.tokenTransfers.size > 0 || transaction.nftTransfers.size > 0) {
    throw new Error("Wallet returned a transaction with non-HBAR transfers");
  }
  if (transaction.transactionId?.accountId?.toString() !== feePayer) {
    throw new Error("Wallet returned a transaction with an unexpected fee payer");
  }
  const net = new Map<string, bigint>();
  for (const [account, hbar] of transaction.hbarTransfers) {
    const key = account.toString();
    net.set(key, (net.get(key) ?? 0n) + BigInt(hbar.toTinybars().toString()));
  }
  if (net.size !== 2 || net.get(payer) !== -amount || net.get(payTo) !== amount) {
    throw new Error("Wallet returned a transfer that does not match the approved quote");
  }
}

export function setSingleNodeAccountId(
  transaction: TransferTransaction,
  network: Readonly<Record<string, string | AccountId>>,
): void {
  const nodeAccountId = Object.values(network).find(
    (value): value is AccountId => value instanceof AccountId,
  );
  if (!nodeAccountId) throw new Error("Wallet network has no valid Hedera node account");
  transaction.setNodeAccountIds([nodeAccountId]);
}

function decodeBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export type WalletSignRequest = (params: {
  readonly signerAccountId: string;
  readonly transactionBody: string;
}) => Promise<{ readonly signatureMap: unknown }>;

/**
 * Have the wallet sign the transaction's exact body bytes.
 *
 * WalletConnect's `DAppSigner.signTransaction()` does not do this: it re-encodes the
 * body with its own protobuf writer, which omits default fields that the SDK writes
 * out, has the wallet sign those different bytes, and attaches that signature to the
 * SDK's body. The signature then never verifies against the transaction (x402
 * `invalid_exact_hedera_payload_signature_invalid`). Here the wallet is sent the very
 * `bodyBytes` that the facilitator and the network check.
 */
export async function signExactBodyWithWallet(
  transaction: TransferTransaction,
  signerAccountId: string,
  request: WalletSignRequest,
): Promise<TransferTransaction> {
  if (!transaction.isFrozen()) transaction.freeze();
  const list = proto.TransactionList.decode(transaction.toBytes());
  const [entry] = list.transactionList;
  if (list.transactionList.length !== 1 || !entry.signedTransactionBytes) {
    throw new Error("Payment transaction must be frozen for exactly one node");
  }
  const signedTx = proto.SignedTransaction.decode(entry.signedTransactionBytes);
  if (signedTx.bodyBytes.length === 0) {
    throw new Error("Payment transaction has no body bytes");
  }
  const { signatureMap } = await request({
    signerAccountId,
    transactionBody: encodeBytes(signedTx.bodyBytes),
  });
  if (typeof signatureMap !== "string" || signatureMap === "") {
    throw new Error("Wallet returned no signature");
  }
  const walletSigPairs = proto.SignatureMap.decode(decodeBytes(signatureMap)).sigPair;
  if (walletSigPairs.length === 0) throw new Error("Wallet returned no signature");
  const merged = proto.SignedTransaction.encode({
    bodyBytes: signedTx.bodyBytes,
    sigMap: { sigPair: [...(signedTx.sigMap?.sigPair ?? []), ...walletSigPairs] },
  }).finish();
  const signed = Transaction.fromBytes(
    proto.TransactionList.encode({
      transactionList: [{ signedTransactionBytes: merged }],
    }).finish(),
  );
  if (!(signed instanceof TransferTransaction)) {
    throw new Error("Wallet returned an unsupported Hedera transaction");
  }
  return signed;
}

export async function createPaymentHeader(
  walletSigner: WalletSigner,
  payer: string,
  paymentRequired: PaymentRequired,
  requirements: PaymentRequirements,
): Promise<{ readonly header: string; readonly transactionId: string }> {
  let transactionId: string | undefined;
  const scheme = new ExactHederaScheme({
    accountId: payer,
    createPartiallySignedTransferTransaction: async (accepted) => {
      const feePayer = accepted.extra.feePayer;
      if (typeof feePayer !== "string" || !/^\d+\.\d+\.\d+$/.test(feePayer)) {
        throw new Error("Payment quote has no valid facilitator fee payer");
      }
      const amount = BigInt(accepted.amount);
      if (
        accepted.network !== requirements.network ||
        accepted.asset !== requirements.asset ||
        accepted.payTo !== requirements.payTo ||
        amount !== BigInt(requirements.amount)
      ) {
        throw new Error("Payment requirement changed before wallet signing");
      }
      const transfer = new TransferTransaction()
        .addHbarTransfer(payer, Hbar.fromTinybars((-amount).toString()))
        .addHbarTransfer(accepted.payTo, Hbar.fromTinybars(amount.toString()))
        .setTransactionId(TransactionId.generate(AccountId.fromString(feePayer)));
      setSingleNodeAccountId(transfer, walletSigner.getNetwork());
      const signed = await signExactBodyWithWallet(
        transfer,
        `${HederaChainId.Testnet}:${payer}`,
        (params) =>
          walletSigner.request<{ signatureMap: unknown }>({
            method: HederaJsonRpcMethod.SignTransaction,
            params,
          }),
      );
      assertExactHbarTransfer(signed, payer, accepted.payTo, amount, feePayer);
      transactionId = signed.transactionId?.toString();
      if (!transactionId) throw new Error("Signed Hedera transaction has no transaction ID");
      return encodeBytes(signed.toBytes());
    },
  });
  const result = await scheme.createPaymentPayload(2, requirements);
  const payload: PaymentPayload = {
    x402Version: 2,
    resource: paymentRequired.resource,
    accepted: requirements,
    payload: result.payload,
  };
  const header = encodePaymentSignatureHeader(payload);
  const encoded = decodePaymentSignatureHeader(header).payload.transaction;
  if (typeof encoded !== "string" || !transactionId) {
    throw new Error("Wallet did not return a signed Hedera transaction");
  }
  return { header, transactionId };
}
