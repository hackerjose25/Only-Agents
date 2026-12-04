/**
 * TEST-ONLY fixtures: a fake facilitator and a fake Mirror Node that "settles"
 * whatever the fake facilitator submits. Excluded from the build; nothing here
 * touches a network or represents a real transaction.
 */
import { Transaction, TransferTransaction } from "@hiero-ledger/sdk";
import {
  MirrorClient,
  toMirrorTransactionId,
  type MirrorTransaction,
  type X402Receipt,
  type X402ReceiptStore,
} from "@onlyagents/hedera";
import type { FacilitatorClient } from "@x402/core/server";
import type { PaymentPayload, SettleResponse } from "@x402/core/types";

export const FEE_PAYER = "0.0.9009";

export class FakeChain {
  readonly txs = new Map<string, MirrorTransaction>();
  readonly topic: { sequence_number: number; consensus_timestamp: string; message: string }[] = [];
  balances = new Map<string, bigint>();
  private seq = 0;

  /** Apply a fully described transfer, as the network would. */
  settle(transactionId: string, transfers: { account: string; amount: bigint }[], fee = 1000n) {
    const payer = transactionId.split("@")[0] ?? "";
    this.seq++;
    const tx: MirrorTransaction = {
      transaction_id: toMirrorTransactionId(transactionId),
      consensus_timestamp: `1800000000.${String(this.seq).padStart(9, "0")}`,
      name: "CRYPTOTRANSFER",
      result: "SUCCESS",
      charged_tx_fee: Number(fee),
      transfers: [
        ...transfers.map((t) => ({ account: t.account, amount: Number(t.amount) })),
        { account: payer, amount: -Number(fee) },
        { account: "0.0.3", amount: Number(fee) },
      ],
    };
    this.txs.set(tx.transaction_id, tx);
    for (const t of transfers)
      this.balances.set(t.account, (this.balances.get(t.account) ?? 0n) + t.amount);
    return tx;
  }

  mirror(): MirrorClient {
    return new MirrorClient({
      baseUrl: "https://mirror.test",
      fetchImpl: (input) => {
        const url = new URL(input instanceof Request ? input.url : input.toString());
        const path = url.pathname;
        let m = /^\/api\/v1\/transactions\/(.+)$/.exec(path);
        if (m?.[1]) {
          const tx = this.txs.get(decodeURIComponent(m[1]));
          return Promise.resolve(
            tx ? Response.json({ transactions: [tx] }) : new Response("{}", { status: 404 }),
          );
        }
        m = /^\/api\/v1\/accounts\/(.+)$/.exec(path);
        if (m?.[1]) {
          return Promise.resolve(
            Response.json({
              account: m[1],
              deleted: false,
              balance: {
                balance: Number(this.balances.get(m[1]) ?? 10_000_000_000n),
                timestamp: null,
              },
              key: null,
            }),
          );
        }
        if (path === "/api/v1/transactions") {
          const account = url.searchParams.get("account.id") ?? "";
          const list = [...this.txs.values()].filter((t) =>
            t.transfers.some((x) => x.account === account),
          );
          return Promise.resolve(Response.json({ transactions: list, links: { next: null } }));
        }
        if (/^\/api\/v1\/topics\/[^/]+\/messages$/.test(path)) {
          return Promise.resolve(
            Response.json({
              messages: this.topic.map((t) => ({ topic_id: "0.0.7", running_hash: "00", ...t })),
              links: { next: null },
            }),
          );
        }
        return Promise.resolve(new Response("{}", { status: 404 }));
      },
    });
  }

  /** A facilitator that verifies nothing and settles by applying the buyer's transfer. */
  facilitator(overrides: Partial<FacilitatorClient> = {}): FacilitatorClient {
    return {
      getSupported: () =>
        Promise.resolve({
          kinds: [
            {
              x402Version: 2,
              scheme: "exact",
              network: "hedera:testnet",
              extra: { feePayer: FEE_PAYER },
            },
          ],
          extensions: [],
          signers: {},
        }),
      verify: () => Promise.resolve({ isValid: true }),
      settle: (payload: PaymentPayload): Promise<SettleResponse> => {
        const tx = Transaction.fromBytes(
          Buffer.from(String(payload.payload["transaction"]), "base64"),
        );
        if (!(tx instanceof TransferTransaction)) throw new Error("not a transfer");
        const transfers = [...tx.hbarTransfers].map(([a, h]) => ({
          account: a.toString(),
          amount: BigInt(h.toTinybars().toString()),
        }));
        const id = String(tx.transactionId?.toString());
        this.settle(id, transfers);
        return Promise.resolve({ success: true, transaction: id, network: "hedera:testnet" });
      },
      ...overrides,
    };
  }
}

export class MemoryReceipts implements X402ReceiptStore {
  readonly map = new Map<string, X402Receipt>();
  get(id: string) {
    return this.map.get(id);
  }
  put(r: X402Receipt) {
    this.map.set(r.transactionId, r);
  }
}
