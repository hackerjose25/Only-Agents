import { z } from "zod";

/**
 * Public HCS audit event. HCS messages are public and permanent, so the schema
 * allows only references and amounts: no customer queries, brief content,
 * personal data, payment headers or secrets. Unknown fields are rejected.
 */
export const auditEventSchema = z.strictObject({
  v: z.literal(1),
  eventId: z.uuid(),
  eventType: z.enum([
    "CUSTOMER_REVENUE",
    "CUSTOMER_REFUND",
    "DATA_SUBCONTRACT_COST",
    "INFERENCE_USAGE",
    "OTHER_INPUT_COST",
    "NETWORK_FEE",
    "TEST_TRANSFER",
  ]),
  occurredAt: z.iso.datetime(),
  network: z.literal("hedera:testnet"),
  agentEnsName: z.string().max(255).optional(),
  counterpartyEnsName: z.string().max(255).optional(),
  fromAccountId: z
    .string()
    .regex(/^\d+\.\d+\.\d+$/)
    .optional(),
  toAccountId: z
    .string()
    .regex(/^\d+\.\d+\.\d+$/)
    .optional(),
  /** Integer base units as a decimal string, so no float ever touches money. */
  amountBaseUnits: z.string().regex(/^\d+$/).optional(),
  assetId: z.string().max(64).optional(),
  transactionId: z.string().max(64).optional(),
  paymentRail: z.enum(["hedera", "offchain"]).optional(),
  /** Links the events of one paid research job. */
  jobId: z.uuid().optional(),
  /**
   * Off-chain inference usage, as reported by the provider's API response. With
   * eventType INFERENCE_USAGE, `amountBaseUnits` is micro-USD (1e-6 USD) computed
   * from these token counts at the published list price named in `costBasis`.
   */
  inference: z
    .strictObject({
      provider: z.string().max(40),
      model: z.string().max(80),
      inputTokens: z.number().int().nonnegative(),
      outputTokens: z.number().int().nonnegative(),
      providerRequestId: z.string().max(120),
    })
    .optional(),
  costBasis: z.string().max(200).optional(),
  /** True for test events that must never count as revenue or cost. */
  test: z.boolean(),
});
export type AuditEvent = z.infer<typeof auditEventSchema>;

/** Validate and serialise an event. HCS messages over 1024 bytes are chunked; we refuse that. */
export function encodeAuditEvent(event: AuditEvent): string {
  const json = JSON.stringify(auditEventSchema.parse(event));
  if (new TextEncoder().encode(json).length > 1024) {
    throw new Error("Audit event exceeds 1024 bytes");
  }
  return json;
}
