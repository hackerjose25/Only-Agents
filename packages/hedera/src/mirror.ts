import { z } from "zod";

/**
 * Read-only Hedera Mirror Node client. This is the independent check that a
 * transaction or HCS message really reached consensus; a local record or an
 * SDK receipt alone is not treated as proof.
 *
 * REST API: https://docs.hedera.com/hedera/sdks-and-apis/rest-api
 */

const accountSchema = z.object({
  account: z.string(),
  evm_address: z.string().nullable().optional(),
  deleted: z.boolean(),
  balance: z.object({ balance: z.number().int(), timestamp: z.string().nullable() }),
  key: z.object({ _type: z.string(), key: z.string() }).nullable(),
});
export type MirrorAccount = z.infer<typeof accountSchema>;

const transactionSchema = z.object({
  transactions: z
    .array(
      z.object({
        transaction_id: z.string(),
        consensus_timestamp: z.string(),
        name: z.string(),
        result: z.string(),
        charged_tx_fee: z.number().int(),
        memo_base64: z.string().nullable().optional(),
        transfers: z.array(z.object({ account: z.string(), amount: z.number().int() })),
      }),
    )
    .min(1),
});
export type MirrorTransaction = z.infer<typeof transactionSchema>["transactions"][number];

const topicMessageSchema = z.object({
  topic_id: z.string(),
  sequence_number: z.number().int(),
  consensus_timestamp: z.string(),
  message: z.string(),
  running_hash: z.string(),
});
export type MirrorTopicMessage = z.infer<typeof topicMessageSchema>;

export class MirrorNodeError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "MirrorNodeError";
  }
}

/**
 * Convert an SDK transaction ID (`0.0.123@1700000000.000000001`) to the
 * Mirror Node form (`0.0.123-1700000000-000000001`).
 */
export function toMirrorTransactionId(sdkTransactionId: string): string {
  const match = /^(\d+\.\d+\.\d+)@(\d+)\.(\d+)$/.exec(sdkTransactionId);
  if (!match) {
    throw new MirrorNodeError(`Unrecognised transaction ID format: ${sdkTransactionId}`);
  }
  const [, account, seconds, nanos] = match as unknown as [string, string, string, string];
  return `${account}-${seconds}-${nanos.padStart(9, "0")}`;
}

export interface MirrorClientOptions {
  readonly baseUrl: string;
  readonly timeoutMs?: number;
  readonly fetchImpl?: typeof fetch;
}

export class MirrorClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: MirrorClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private async get<T>(path: string, schema: z.ZodType<T>): Promise<T | undefined> {
    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      signal: AbortSignal.timeout(this.timeoutMs),
      headers: { accept: "application/json" },
    });
    if (response.status === 404) return undefined;
    if (!response.ok) {
      throw new MirrorNodeError(
        `Mirror Node ${path} returned HTTP ${String(response.status)}`,
        response.status,
      );
    }
    const parsed = schema.safeParse(await response.json());
    if (!parsed.success) {
      throw new MirrorNodeError(`Mirror Node ${path} returned an unexpected shape`);
    }
    return parsed.data;
  }

  getAccount(accountId: string): Promise<MirrorAccount | undefined> {
    return this.get(`/api/v1/accounts/${accountId}?transactions=false`, accountSchema);
  }

  async getTransaction(sdkTransactionId: string): Promise<MirrorTransaction | undefined> {
    const id = toMirrorTransactionId(sdkTransactionId);
    const body = await this.get(`/api/v1/transactions/${id}`, transactionSchema);
    return body?.transactions[0];
  }

  /**
   * Total HBAR the account sent in successful crypto transfers since `sinceSeconds`
   * (Unix seconds), excluding network fees. Used for the daily spend cap, so the
   * cap is based on the network's record rather than a local counter.
   */
  async getOutgoingTinybarsSince(accountId: string, sinceSeconds: bigint): Promise<bigint> {
    const listSchema = z.object({
      transactions: z.array(transactionSchema.shape.transactions.element),
      links: z.object({ next: z.string().nullable() }),
    });
    let path: string | null =
      `/api/v1/transactions?account.id=${accountId}&transactiontype=cryptotransfer` +
      `&result=success&timestamp=gte:${sinceSeconds.toString()}&limit=100&order=asc`;
    let total = 0n;
    for (let page = 0; path !== null; page++) {
      if (page >= 50) throw new MirrorNodeError("Too many pages while summing daily spend");
      const body: z.infer<typeof listSchema> | undefined = await this.get(path, listSchema);
      if (!body) break;
      for (const tx of body.transactions) {
        const net = tx.transfers
          .filter((t) => t.account === accountId)
          .reduce((sum, t) => sum + BigInt(t.amount), 0n);
        const outgoing = -net - BigInt(tx.charged_tx_fee);
        if (outgoing > 0n && tx.transaction_id.startsWith(`${accountId}-`)) total += outgoing;
      }
      path = body.links.next;
    }
    return total;
  }

  getTopicMessage(
    topicId: string,
    sequenceNumber: bigint,
  ): Promise<MirrorTopicMessage | undefined> {
    return this.get(
      `/api/v1/topics/${topicId}/messages/${sequenceNumber.toString()}`,
      topicMessageSchema,
    );
  }

  /**
   * Poll until the Mirror Node has indexed a record. Mirror Nodes lag consensus
   * by a few seconds; a missing record within the deadline is a failure.
   */
  async waitFor<T>(
    lookup: () => Promise<T | undefined>,
    { attempts = 15, intervalMs = 2_000 }: { attempts?: number; intervalMs?: number } = {},
  ): Promise<T> {
    for (let i = 0; i < attempts; i++) {
      const value = await lookup();
      if (value !== undefined) return value;
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
    throw new MirrorNodeError("Record not found on Mirror Node before the deadline");
  }
}

/** Confirm a transfer settled: SUCCESS and the destination received exactly the amount. */
export function verifyHbarTransfer(
  tx: MirrorTransaction,
  expected: { readonly from: string; readonly to: string; readonly amountTinybars: bigint },
): { readonly ok: true } | { readonly ok: false; readonly reason: string } {
  if (tx.name !== "CRYPTOTRANSFER") return { ok: false, reason: `type is ${tx.name}` };
  if (tx.result !== "SUCCESS") return { ok: false, reason: `result is ${tx.result}` };
  const net = new Map<string, bigint>();
  for (const t of tx.transfers) {
    net.set(t.account, (net.get(t.account) ?? 0n) + BigInt(t.amount));
  }
  if (net.get(expected.to) !== expected.amountTinybars) {
    return { ok: false, reason: "destination did not receive the expected amount" };
  }
  // The payer also pays the network fee, so it loses at least the amount.
  const fromNet = net.get(expected.from);
  if (fromNet === undefined || fromNet > -expected.amountTinybars) {
    return { ok: false, reason: "payer was not debited the expected amount" };
  }
  return { ok: true };
}
