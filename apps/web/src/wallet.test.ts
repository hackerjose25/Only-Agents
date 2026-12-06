import {
  AccountId,
  Client,
  Hbar,
  PrivateKey,
  TransactionId,
  TransferTransaction,
} from "@hiero-ledger/sdk";
import {
  transactionBodyToBase64String,
  transactionToTransactionBody,
} from "@hashgraph/hedera-wallet-connect";
import { proto } from "@hiero-ledger/proto";
import { describe, expect, it } from "vitest";
import {
  assertExactHbarTransfer,
  setSingleNodeAccountId,
  signExactBodyWithWallet,
  type WalletSignRequest,
} from "./wallet.js";

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

/** Test-only wallet: signs whatever body bytes it is sent with an ephemeral key. */
function fakeWallet(key: PrivateKey, seen: string[] = []): WalletSignRequest {
  return ({ signerAccountId, transactionBody }) => {
    seen.push(signerAccountId);
    const signature = key.sign(Buffer.from(transactionBody, "base64"));
    const sigMap = proto.SignatureMap.encode({
      sigPair: [{ pubKeyPrefix: key.publicKey.toBytesRaw(), ECDSASecp256k1: signature }],
    }).finish();
    return Promise.resolve({ signatureMap: b64(sigMap) });
  };
}

function singleNodeTransfer(): TransferTransaction {
  const tx = transfer();
  tx.setNodeAccountIds([AccountId.fromString("0.0.3")]);
  return tx.freezeWith(Client.forTestnet());
}

describe("wallet signing of the exact transaction body", () => {
  it("produces a payer signature the x402 verifier accepts", async () => {
    const key = PrivateKey.generateECDSA();
    const seen: string[] = [];
    const signed = await signExactBodyWithWallet(
      singleNodeTransfer(),
      "hedera:testnet:0.0.123",
      fakeWallet(key, seen),
    );
    expect(seen).toEqual(["hedera:testnet:0.0.123"]);
    expect(key.publicKey.verifyTransaction(signed)).toBe(true);
    assertExactHbarTransfer(signed, payer, payTo, amount, feePayer);
  });

  it("documents why WalletConnect's re-encoded body cannot be used", () => {
    const tx = singleNodeTransfer();
    const reencoded = Buffer.from(
      transactionBodyToBase64String(
        transactionToTransactionBody(tx, AccountId.fromString("0.0.3")),
      ),
      "base64",
    );
    const list = proto.TransactionList.decode(tx.toBytes());
    const entry = list.transactionList[0].signedTransactionBytes;
    if (!entry) throw new Error("test transaction has no signed bytes");
    const sdkBody = Buffer.from(proto.SignedTransaction.decode(entry).bodyBytes);
    expect(reencoded.equals(sdkBody)).toBe(false);
  });

  it("refuses a transaction frozen for several nodes", async () => {
    const tx = transfer();
    tx.setNodeAccountIds([AccountId.fromString("0.0.3"), AccountId.fromString("0.0.4")]);
    tx.freezeWith(Client.forTestnet());
    await expect(
      signExactBodyWithWallet(tx, "hedera:testnet:0.0.123", fakeWallet(PrivateKey.generateECDSA())),
    ).rejects.toThrow("exactly one node");
  });

  it("refuses an empty wallet signature map", async () => {
    await expect(
      signExactBodyWithWallet(singleNodeTransfer(), "hedera:testnet:0.0.123", () =>
        Promise.resolve({
          signatureMap: b64(proto.SignatureMap.encode({ sigPair: [] }).finish()),
        }),
      ),
    ).rejects.toThrow("no signature");
  });
});

const payer = "0.0.123";
const payTo = "0.0.456";
const feePayer = "0.0.789";
const amount = 200_000_000n;

function transfer(payerAmount = -amount, payToAmount = amount): TransferTransaction {
  return new TransferTransaction()
    .addHbarTransfer(payer, Hbar.fromTinybars(payerAmount.toString()))
    .addHbarTransfer(payTo, Hbar.fromTinybars(payToAmount.toString()))
    .setTransactionId(TransactionId.generate(AccountId.fromString(feePayer)));
}

describe("signed wallet transaction policy", () => {
  it("limits wallet signing to one node account from its network", () => {
    const tx = transfer();
    const nodeAccountId = AccountId.fromString("0.0.3");
    setSingleNodeAccountId(tx, {
      "127.0.0.1:50211": nodeAccountId,
      "127.0.0.1:50212": AccountId.fromString("0.0.4"),
    });
    expect(tx.nodeAccountIds).toEqual([nodeAccountId]);
  });

  it("fails closed when the wallet network has no node account IDs", () => {
    expect(() => {
      setSingleNodeAccountId(transfer(), {});
    }).toThrow("Wallet network has no valid Hedera node account");
  });

  it("keeps a testnet transaction signature verifiable after freezing", async () => {
    const client = Client.forName("testnet");
    try {
      const tx = transfer();
      setSingleNodeAccountId(tx, client.network);
      tx.freezeWith(client);
      const key = PrivateKey.generateECDSA();
      const signed = await tx.sign(key);
      expect(signed._signedTransactions.list).toHaveLength(1);
      expect(key.publicKey.verifyTransaction(signed)).toBe(true);
    } finally {
      client.close();
    }
  });

  it("accepts only the quoted native-HBAR transfer and facilitator transaction ID", () => {
    expect(() => {
      assertExactHbarTransfer(transfer(), payer, payTo, amount, feePayer);
    }).not.toThrow();
  });

  it("rejects a transfer with a different amount", () => {
    expect(() => {
      assertExactHbarTransfer(transfer(-amount - 1n, amount + 1n), payer, payTo, amount, feePayer);
    }).toThrow("does not match the approved quote");
  });

  it("rejects an unexpected facilitator fee payer", () => {
    expect(() => {
      assertExactHbarTransfer(transfer(), payer, payTo, amount, "0.0.999");
    }).toThrow("unexpected fee payer");
  });

  it("rejects an additional HBAR destination", () => {
    const withAdditionalTransfer = transfer().addHbarTransfer("0.0.987", Hbar.fromTinybars("1"));
    expect(() => {
      assertExactHbarTransfer(withAdditionalTransfer, payer, payTo, amount, feePayer);
    }).toThrow("does not match the approved quote");
  });
});
