import { describe, expect, it } from "vitest";
import {
  mirrorTransactionId,
  researchBriefResourceUrl,
  selectEnsVerifiedHbarRequirement,
  verifyMirrorHbarPayment,
  type EnsPayment,
} from "./checkout-policy.js";

const ensAgent: EnsPayment = {
  endpoint: "https://agents.example/research",
  accountId: "0.0.1111",
  payment: { protocol: "x402", scheme: "exact", network: "hedera:testnet", asset: "0.0.0" },
};

const challenge = {
  x402Version: 2,
  resource: {
    url: "https://agents.example/research/brief",
    description: "One research brief",
    mimeType: "application/json",
  },
  accepts: [
    {
      scheme: "exact",
      network: "hedera:testnet",
      amount: "200000000",
      asset: "0.0.0",
      payTo: "0.0.1111",
      maxTimeoutSeconds: 180,
      extra: { feePayer: "0.0.2222" },
    },
  ],
};

describe("browser checkout policy", () => {
  it("derives the paid resource URL from the ENS endpoint rather than the UI origin", () => {
    expect(
      researchBriefResourceUrl("https://cell-valve-medical-log.trycloudflare.com/research"),
    ).toBe("https://cell-valve-medical-log.trycloudflare.com/research/brief");
  });

  it("accepts only a unique quote matching live ENS and the per-brief cap", () => {
    const selected = selectEnsVerifiedHbarRequirement(
      challenge,
      ensAgent,
      "https://agents.example/research/brief",
      200_000_000n,
    );
    expect(selected.requirements.amount).toBe("200000000");
  });

  it.each([
    ["wrong payee", { ...challenge, accepts: [{ ...challenge.accepts[0], payTo: "0.0.9999" }] }],
    [
      "wrong network",
      { ...challenge, accepts: [{ ...challenge.accepts[0], network: "hedera:mainnet" }] },
    ],
    ["wrong asset", { ...challenge, accepts: [{ ...challenge.accepts[0], asset: "0.0.1234" }] }],
    ["over cap", { ...challenge, accepts: [{ ...challenge.accepts[0], amount: "200000001" }] }],
    [
      "wrong resource",
      { ...challenge, resource: { ...challenge.resource, url: "https://agents.example/other" } },
    ],
  ])("rejects %s without a wallet signature", (_label, untrusted) => {
    expect(() =>
      selectEnsVerifiedHbarRequirement(
        untrusted,
        ensAgent,
        "https://agents.example/research/brief",
        200_000_000n,
      ),
    ).toThrow();
  });

  it("converts a Hedera transaction ID to Mirror Node syntax", () => {
    expect(mirrorTransactionId("0.0.3333@1700000000.1")).toBe("0.0.3333-1700000000-000000001");
  });

  it("requires a successful exact payer-to-payee Mirror Node transfer", () => {
    const expected = {
      transactionId: "0.0.3333@1700000000.1",
      payer: "0.0.3333",
      payTo: "0.0.1111",
      amountTinybars: 200_000_000n,
    };
    const transaction = {
      transaction_id: "0.0.3333-1700000000-000000001",
      result: "SUCCESS",
      consensus_timestamp: "1700000001.000000000",
      transfers: [
        { account: "0.0.3333", amount: -200_000_000 },
        { account: "0.0.1111", amount: 200_000_000 },
        { account: "0.0.2222", amount: -1_000_000 },
      ],
    };
    expect(verifyMirrorHbarPayment({ transactions: [transaction] }, expected)).toBe(
      "1700000001.000000000",
    );
    expect(() =>
      verifyMirrorHbarPayment(
        { transactions: [{ ...transaction, result: "FAIL_INVALID" }] },
        expected,
      ),
    ).toThrow(/did not confirm/);
    expect(() =>
      verifyMirrorHbarPayment(
        { transactions: [{ ...transaction, transfers: [{ account: "0.0.3333", amount: -1 }] }] },
        expected,
      ),
    ).toThrow(/exact payer and payee/);
  });
});
