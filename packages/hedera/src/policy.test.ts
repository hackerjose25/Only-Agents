import { describe, expect, it } from "vitest";
import { checkSpend, type SpendPolicy } from "./policy.js";

// Test-only account IDs; not real agent accounts.
const policy: SpendPolicy = {
  perRequestCapTinybars: 100n,
  dailyCapTinybars: 250n,
  minRetainedBalanceTinybars: 1_000n,
  allowedDestinations: new Set(["0.0.2002"]),
};
const ok = {
  destination: "0.0.2002",
  amountTinybars: 50n,
  spentTodayTinybars: 0n,
  balanceTinybars: 10_000n,
};

describe("checkSpend", () => {
  it("allows a payment within every limit", () => {
    expect(checkSpend(policy, ok)).toEqual({ allowed: true });
  });

  it.each([
    [{ amountTinybars: 0n }, "NON_POSITIVE_AMOUNT"],
    [{ amountTinybars: -5n }, "NON_POSITIVE_AMOUNT"],
    [{ destination: "0.0.9999" }, "DESTINATION_NOT_ALLOWED"],
    [{ amountTinybars: 101n }, "PER_REQUEST_CAP_EXCEEDED"],
    [{ spentTodayTinybars: 201n }, "DAILY_CAP_EXCEEDED"],
    [{ balanceTinybars: 1_049n }, "MIN_RETAINED_BALANCE"],
  ] as const)("refuses %o with %s", (override, reason) => {
    expect(checkSpend(policy, { ...ok, ...override })).toEqual({ allowed: false, reason });
  });

  it("allows a payment that exactly reaches the caps", () => {
    expect(
      checkSpend(policy, {
        ...ok,
        amountTinybars: 100n,
        spentTodayTinybars: 150n,
        balanceTinybars: 1_100n,
      }),
    ).toEqual({ allowed: true });
  });
});
