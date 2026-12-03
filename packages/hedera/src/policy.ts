/**
 * Deterministic spend policy for outgoing HBAR payments.
 *
 * Every outgoing transfer must pass `checkSpend` before it is signed. The
 * policy is plain code: model output never reaches it, and it cannot be
 * relaxed at runtime.
 */

export interface SpendPolicy {
  /** Largest single payment, in tinybars. */
  readonly perRequestCapTinybars: bigint;
  /** Largest total of payments in one UTC day, in tinybars. */
  readonly dailyCapTinybars: bigint;
  /** Balance the paying account must keep after the payment, in tinybars. */
  readonly minRetainedBalanceTinybars: bigint;
  /** Hedera account IDs that may receive payments. */
  readonly allowedDestinations: ReadonlySet<string>;
}

export interface SpendRequest {
  readonly destination: string;
  readonly amountTinybars: bigint;
  /** Already paid out today (UTC) by this account, in tinybars. */
  readonly spentTodayTinybars: bigint;
  /** Current balance of the paying account, in tinybars, from the network. */
  readonly balanceTinybars: bigint;
}

export type SpendDecision =
  | { readonly allowed: true }
  | {
      readonly allowed: false;
      readonly reason:
        | "NON_POSITIVE_AMOUNT"
        | "DESTINATION_NOT_ALLOWED"
        | "PER_REQUEST_CAP_EXCEEDED"
        | "DAILY_CAP_EXCEEDED"
        | "MIN_RETAINED_BALANCE";
    };

export function checkSpend(policy: SpendPolicy, request: SpendRequest): SpendDecision {
  if (request.amountTinybars <= 0n) {
    return { allowed: false, reason: "NON_POSITIVE_AMOUNT" };
  }
  if (!policy.allowedDestinations.has(request.destination)) {
    return { allowed: false, reason: "DESTINATION_NOT_ALLOWED" };
  }
  if (request.amountTinybars > policy.perRequestCapTinybars) {
    return { allowed: false, reason: "PER_REQUEST_CAP_EXCEEDED" };
  }
  if (request.spentTodayTinybars + request.amountTinybars > policy.dailyCapTinybars) {
    return { allowed: false, reason: "DAILY_CAP_EXCEEDED" };
  }
  if (request.balanceTinybars - request.amountTinybars < policy.minRetainedBalanceTinybars) {
    return { allowed: false, reason: "MIN_RETAINED_BALANCE" };
  }
  return { allowed: true };
}

export class SpendPolicyError extends Error {
  constructor(readonly reason: string) {
    super(`Payment refused by spend policy: ${reason}`);
    this.name = "SpendPolicyError";
  }
}
