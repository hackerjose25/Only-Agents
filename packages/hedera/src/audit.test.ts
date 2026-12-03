import { describe, expect, it } from "vitest";
import { encodeAuditEvent, type AuditEvent } from "./audit.js";

// Test-only event; not published anywhere.
const event: AuditEvent = {
  v: 1,
  eventId: "6f1c1f1e-8a2b-4c3d-9e4f-0a1b2c3d4e5f",
  eventType: "TEST_TRANSFER",
  occurredAt: "2026-12-04T00:00:00.000Z",
  network: "hedera:testnet",
  fromAccountId: "0.0.1001",
  toAccountId: "0.0.2002",
  amountBaseUnits: "10000000",
  assetId: "HBAR",
  paymentRail: "hedera",
  test: true,
};

describe("encodeAuditEvent", () => {
  it("encodes a valid event as JSON", () => {
    expect(JSON.parse(encodeAuditEvent(event))).toEqual(event);
  });

  it("rejects fields outside the public schema, such as customer content", () => {
    const leaky = { ...event, customerQuery: "private question" } as unknown as AuditEvent;
    expect(() => encodeAuditEvent(leaky)).toThrow();
  });

  it("rejects decimal amounts", () => {
    expect(() => encodeAuditEvent({ ...event, amountBaseUnits: "0.1" })).toThrow();
  });

  it("rejects mainnet events", () => {
    const mainnet = { ...event, network: "hedera:mainnet" } as unknown as AuditEvent;
    expect(() => encodeAuditEvent(mainnet)).toThrow();
  });
});
