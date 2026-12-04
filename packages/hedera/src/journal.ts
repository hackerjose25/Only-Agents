import { z } from "zod";
import { JsonRecordFile } from "./json-file.js";

/**
 * Payment journal: the local record of each payment attempt, written before the
 * transaction is submitted. It is not proof of payment (only the Mirror Node is);
 * it exists so that after a crash the agent knows which transaction ID to look up
 * before deciding whether paying again is safe.
 */

const accountId = z.string().regex(/^\d+\.\d+\.\d+$/);
const tinybars = z.string().regex(/^\d+$/);

export const paymentRecordSchema = z.strictObject({
  /** Caller-chosen idempotency key: one key means one payment, however many attempts. */
  key: z.string().min(1).max(128),
  state: z.enum(["PENDING", "CONFIRMED", "FAILED", "EXPIRED"]),
  from: accountId,
  to: accountId,
  amountTinybars: tinybars,
  memo: z.string().max(100),
  /** SDK form, `0.0.x@seconds.nanos`, fixed before submission. */
  transactionId: z.string().regex(/^\d+\.\d+\.\d+@\d+\.\d+$/),
  /** After this (valid start + valid duration) the network can no longer accept the transaction. */
  expiresAtMs: z.number().int().positive(),
  attempt: z.number().int().positive(),
  consensusTimestamp: z.string().optional(),
  chargedFeeTinybars: tinybars.optional(),
  failureReason: z.string().max(300).optional(),
  updatedAt: z.iso.datetime(),
});
export type PaymentRecord = z.infer<typeof paymentRecordSchema>;

export interface PaymentJournal {
  get(key: string): PaymentRecord | undefined;
  put(record: PaymentRecord): void;
}

/**
 * JSON-file journal for a single process, written atomically (see JsonRecordFile).
 * A corrupt file is an error, not empty.
 */
export class FileJournal implements PaymentJournal {
  private readonly file: JsonRecordFile<PaymentRecord>;

  constructor(path: string) {
    this.file = new JsonRecordFile(path, paymentRecordSchema, "Payment journal");
  }

  get(key: string): PaymentRecord | undefined {
    return this.file.get(key);
  }

  put(record: PaymentRecord): void {
    this.file.put(record.key, record);
  }
}
