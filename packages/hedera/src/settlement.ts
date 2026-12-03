import type { PaymentRecord } from "./journal.js";
import { verifyHbarTransfer, type MirrorClient, type MirrorTransaction } from "./mirror.js";

/**
 * Reconcile a journalled payment against the Mirror Node.
 *
 * A Hedera transaction ID can reach consensus at most once, and only until its
 * valid start + valid duration. So for a known ID there are four answers:
 *   CONFIRMED  the Mirror Node shows it settled with the expected amounts
 *   FAILED     it reached consensus but did not move the expected amounts
 *   PENDING    not indexed yet and it could still reach consensus: do NOT pay again
 *   EXPIRED    not indexed, and the window plus a grace period has passed: it never
 *              settled, so a new attempt (with a new transaction ID) is safe
 */
export type Settlement =
  | { readonly status: "CONFIRMED"; readonly tx: MirrorTransaction }
  | { readonly status: "FAILED"; readonly reason: string }
  | { readonly status: "PENDING" }
  | { readonly status: "EXPIRED" };

/**
 * Covers Mirror Node indexing lag and local clock skew. If the local clock is
 * behind, we only wait longer; skew ahead of the network must stay below this.
 */
export const SETTLEMENT_GRACE_MS = 60_000;

export function classifySettlement(
  tx: MirrorTransaction | undefined,
  record: Pick<PaymentRecord, "from" | "to" | "amountTinybars" | "expiresAtMs">,
  nowMs: number,
  graceMs: number = SETTLEMENT_GRACE_MS,
): Settlement {
  if (tx) {
    const check = verifyHbarTransfer(tx, {
      from: record.from,
      to: record.to,
      amountTinybars: BigInt(record.amountTinybars),
    });
    return check.ok ? { status: "CONFIRMED", tx } : { status: "FAILED", reason: check.reason };
  }
  return nowMs > record.expiresAtMs + graceMs ? { status: "EXPIRED" } : { status: "PENDING" };
}

export interface SettlementOptions {
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly pollIntervalMs?: number;
  readonly graceMs?: number;
}

/** Poll until the payment is CONFIRMED, FAILED or EXPIRED. Never returns PENDING. */
export async function awaitSettlement(
  mirror: MirrorClient,
  record: PaymentRecord,
  options: SettlementOptions = {},
): Promise<Exclude<Settlement, { status: "PENDING" }>> {
  const now = options.now ?? Date.now;
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  for (;;) {
    const settlement = classifySettlement(
      await mirror.getTransaction(record.transactionId),
      record,
      now(),
      options.graceMs,
    );
    if (settlement.status !== "PENDING") return settlement;
    await sleep(options.pollIntervalMs ?? 3_000);
  }
}
