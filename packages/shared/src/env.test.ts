import { describe, expect, it } from "vitest";
import { EnvError, loadEnv, requireEnv } from "./env.js";

// Test-only fake values. They are not real keys or accounts.
const FAKE_KEY = "test-only-not-a-real-key-0000000000";

describe("loadEnv", () => {
  it("accepts a minimal testnet configuration and treats empty strings as unset", () => {
    const env = loadEnv({ HEDERA_NETWORK: "testnet", HEDERA_OPERATOR_ID: "" });
    expect(env.HEDERA_NETWORK).toBe("testnet");
    expect(env.HEDERA_OPERATOR_ID).toBeUndefined();
  });

  it("refuses mainnet", () => {
    expect(() => loadEnv({ HEDERA_NETWORK: "mainnet" })).toThrow(EnvError);
  });

  it("refuses a missing network instead of defaulting", () => {
    expect(() => loadEnv({})).toThrow(/HEDERA_NETWORK/);
  });

  it("parses tinybar caps as bigint integers", () => {
    const env = loadEnv({ HEDERA_NETWORK: "testnet", SPEND_CAP_DAILY_TINYBARS: "500000000" });
    expect(env.SPEND_CAP_DAILY_TINYBARS).toBe(500_000_000n);
  });

  it("validates an optional buyer account ID", () => {
    expect(
      loadEnv({ HEDERA_NETWORK: "testnet", BUYER_ACCOUNT_ID: "0.0.1234" }).BUYER_ACCOUNT_ID,
    ).toBe("0.0.1234");
    expect(() => loadEnv({ HEDERA_NETWORK: "testnet", BUYER_ACCOUNT_ID: "bad" })).toThrow(
      /BUYER_ACCOUNT_ID/,
    );
  });

  it.each(["1.5", "-1", "1e8", "abc"])("rejects non-integer tinybar value %s", (value) => {
    expect(() => loadEnv({ HEDERA_NETWORK: "testnet", SPEND_CAP_DAILY_TINYBARS: value })).toThrow(
      /SPEND_CAP_DAILY_TINYBARS/,
    );
  });

  it("rejects malformed Hedera account IDs", () => {
    expect(() => loadEnv({ HEDERA_NETWORK: "testnet", HEDERA_DATA_ACCOUNT_ID: "12345" })).toThrow(
      /HEDERA_DATA_ACCOUNT_ID/,
    );
  });

  it("rejects non-https endpoints", () => {
    expect(() =>
      loadEnv({ HEDERA_NETWORK: "testnet", X402_FACILITATOR_URL: "http://example.com" }),
    ).toThrow(/X402_FACILITATOR_URL/);
  });

  it("rejects a non-HTTPS public API URL", () => {
    expect(() =>
      loadEnv({ HEDERA_NETWORK: "testnet", PUBLIC_BASE_URL: "http://localhost:8080" }),
    ).toThrow(/PUBLIC_BASE_URL/);
  });

  it("accepts the registered parent ENS name format", () => {
    const env = loadEnv({ HEDERA_NETWORK: "testnet", ENS_PARENT_NAME: "onlyagents.eth" });
    expect(env.ENS_PARENT_NAME).toBe("onlyagents.eth");
  });

  it("accepts an optional public WalletConnect project ID", () => {
    expect(
      loadEnv({ HEDERA_NETWORK: "testnet", WALLETCONNECT_PROJECT_ID: "public-project-id" })
        .WALLETCONNECT_PROJECT_ID,
    ).toBe("public-project-id");
    expect(() =>
      loadEnv({ HEDERA_NETWORK: "testnet", WALLETCONNECT_PROJECT_ID: "" }),
    ).not.toThrow();
  });

  it("never includes secret values in error messages", () => {
    const leaked = "short-secret";
    try {
      loadEnv({ HEDERA_NETWORK: "testnet", HEDERA_OPERATOR_KEY: leaked });
      expect.fail("expected EnvError");
    } catch (error) {
      expect(error).toBeInstanceOf(EnvError);
      expect(String(error)).toContain("HEDERA_OPERATOR_KEY");
      expect(String(error)).not.toContain(leaked);
    }
  });
});

describe("requireEnv", () => {
  it("fails closed when a required variable is missing", () => {
    const env = loadEnv({ HEDERA_NETWORK: "testnet", HEDERA_OPERATOR_ID: "0.0.1001" });
    expect(() => requireEnv(env, ["HEDERA_OPERATOR_ID", "HEDERA_OPERATOR_KEY"])).toThrow(
      /HEDERA_OPERATOR_KEY is required/,
    );
  });

  it("returns the env when all required variables are present", () => {
    const env = loadEnv({
      HEDERA_NETWORK: "testnet",
      HEDERA_OPERATOR_ID: "0.0.1001",
      HEDERA_OPERATOR_KEY: FAKE_KEY,
    });
    const required = requireEnv(env, ["HEDERA_OPERATOR_ID", "HEDERA_OPERATOR_KEY"]);
    expect(required.HEDERA_OPERATOR_ID).toBe("0.0.1001");
  });
});
