import { describe, expect, it } from "vitest";
import { costBasis, costMicroUsd } from "./inference.js";

describe("inference cost", () => {
  it("records $0 on the free tier, where the provider bills nothing", () => {
    expect(costMicroUsd("free", 900, 300)).toBe(0n);
    expect(costBasis("free")).toContain("bills $0");
  });

  it("prices paid-tier tokens at list price in integer micro-USD", () => {
    // 900 x $0.30/MTok + 300 x $2.50/MTok = 270 + 750 micro-USD
    expect(costMicroUsd("paid", 900, 300)).toBe(1020n);
  });

  it("rounds a fractional micro-USD up, never down", () => {
    expect(costMicroUsd("paid", 1, 0)).toBe(1n);
    expect(costMicroUsd("paid", 0, 0)).toBe(0n);
  });
});
