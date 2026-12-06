import { AccountId, Hbar, TransactionId, TransferTransaction } from "@hiero-ledger/sdk";
import { describe, expect, it } from "vitest";
import { assertExactHbarTransfer } from "./wallet.js";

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
