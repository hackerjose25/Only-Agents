import {
  AccountId,
  Client,
  Hbar,
  PrivateKey,
  TransactionId,
  TransferTransaction,
} from "@hiero-ledger/sdk";
import { describe, expect, it } from "vitest";
import { assertExactHbarTransfer, setSingleNodeAccountId } from "./wallet.js";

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
    expect(() => setSingleNodeAccountId(transfer(), {})).toThrow(
      "Wallet network has no valid Hedera node account",
    );
  });

  it("keeps a testnet transaction signature verifiable after freezing", async () => {
    const client = Client.forName("testnet");
    try {
      const tx = transfer();
      setSingleNodeAccountId(tx, client.network);
      await tx.freezeWith(client);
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
