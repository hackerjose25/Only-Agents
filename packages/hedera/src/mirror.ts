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

  /** Follow `links.next` pages; fails closed past `maxPages`. */
  private async paginate<T>(
    firstPath: string,
    itemsOf: (body: unknown) => readonly T[] | undefined,
    pageSchema: z.ZodType,
    maxPages = 50,
  ): Promise<T[]> {
    const items: T[] = [];
    let path: string | null = firstPath;
    for (let page = 0; path !== null; page++) {
      if (page >= maxPages) throw new MirrorNodeError(`Too many pages for ${firstPath}`);
      const body: unknown = await this.get(path, pageSchema);
      if (body === undefined) break;
      items.push(...(itemsOf(body) ?? []));
      path = (body as { links: { next: string | null } }).links.next;
    }
    return items;
  }

  /**
   * Successful crypto transfers involving the account since `sinceSeconds` (Unix
   * seconds), oldest first. Includes transfers whose transaction ID belongs to
   * another account, such as x402 payments where the facilitator is the fee payer.
   */
  listCryptoTransfers(accountId: string, sinceSeconds: bigint): Promise<MirrorTransaction[]> {
    return this.listTransactions(accountId, sinceSeconds, "cryptotransfer");
  }

  /** Successful transactions of any (or one) type involving the account, oldest first. */
  listTransactions(
    accountId: string,
    sinceSeconds: bigint,
    type?: "cryptotransfer" | "consensussubmitmessage",
  ): Promise<MirrorTransaction[]> {
    const pageSchema = z.object({
      transactions: z.array(transactionSchema.shape.transactions.element),
      links: z.object({ next: z.string().nullable() }),
    });
    return this.paginate(
      `/api/v1/transactions?account.id=${accountId}` +
        (type ? `&transactiontype=${type}` : "") +
        `&result=success&timestamp=gte:${sinceSeconds.toString()}&limit=100&order=asc`,
      (body) => (body as z.infer<typeof pageSchema>).transactions,
      pageSchema,
    );
  }

  /** All messages of a topic, oldest first. */
  listTopicMessages(topicId: string, maxPages = 50): Promise<MirrorTopicMessage[]> {
    const pageSchema = z.object({
      messages: z.array(topicMessageSchema),
      links: z.object({ next: z.string().nullable() }),
    });
    return this.paginate(
      `/api/v1/topics/${topicId}/messages?limit=100&order=asc`,
      (body) => (body as z.infer<typeof pageSchema>).messages,
      pageSchema,
      maxPages,
    );
  }

  /**
   * Total HBAR the account sent in successful crypto transfers since `sinceSeconds`
   * (Unix seconds), excluding network fees it paid. Used for the daily spend cap, so
   * the cap is based on the network's record rather than a local counter. Counts
   * transfers whose fee someone else paid (x402 facilitator) too.
   */
  async getOutgoingTinybarsSince(accountId: string, sinceSeconds: bigint): Promise<bigint> {
    let total = 0n;
    for (const tx of await this.listCryptoTransfers(accountId, sinceSeconds)) {
      const outgoing = -netTinybars(tx, accountId) - feePaidBy(tx, accountId);
      if (outgoing > 0n) total += outgoing;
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

/** Net HBAR change of `accountId` in a transaction, including any fee it paid. */
export function netTinybars(tx: MirrorTransaction, accountId: string): bigint {
  return tx.transfers
    .filter((t) => t.account === accountId)
    .reduce((sum, t) => sum + BigInt(t.amount), 0n);
}

/** Network fee charged to `accountId`, if its account is the transaction's payer. */
export function feePaidBy(tx: MirrorTransaction, accountId: string): bigint {
  return tx.transaction_id.startsWith(`${accountId}-`) ? BigInt(tx.charged_tx_fee) : 0n;
}

/** SDK-form transaction ID (`0.0.1@1.2`) from the Mirror Node form (`0.0.1-1-000000002`). */
export function fromMirrorTransactionId(mirrorId: string): string {
  const match = /^(\d+\.\d+\.\d+)-(\d+)-(\d+)$/.exec(mirrorId);
  if (!match) throw new MirrorNodeError(`Unrecognised Mirror Node transaction ID: ${mirrorId}`);
  const [, account, seconds, nanos] = match as unknown as [string, string, string, string];
  return `${account}@${seconds}.${nanos}`;
}
