import type { Client, PrivateKey } from "@hiero-ledger/sdk";
import { publishAuditEvent, type AuditEvent, type MirrorClient } from "@onlyagents/hedera";

/**
 * Publishes audit events to HCS one at a time, in order, with a few retries.
 * HCS records that something happened; it does not prove a payment settled, and
 * a publication failure never reverses or blocks a payment or delivery.
 */

export type AuditStatus =
  | {
      readonly status: "published";
      readonly sequenceNumber: string;
      readonly transactionId: string;
    }
  | { readonly status: "failed"; readonly error: string };

export interface AuditSink {
  publish(event: AuditEvent): Promise<AuditStatus>;
}

export class HcsAuditLog implements AuditSink {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly client: Client,
    private readonly mirror: MirrorClient,
    private readonly topicId: string,
    private readonly submitKey: PrivateKey,
    private readonly attempts = 3,
  ) {}

  publish(event: AuditEvent): Promise<AuditStatus> {
    const run = async (): Promise<AuditStatus> => {
      let lastError = "unknown";
      for (let i = 0; i < this.attempts; i++) {
        try {
          const published = await publishAuditEvent(
            this.client,
            this.mirror,
            this.topicId,
            this.submitKey,
            event,
          );
          return {
            status: "published",
            sequenceNumber: published.sequenceNumber.toString(),
            transactionId: published.transactionId,
          };
        } catch (error) {
          lastError = (error instanceof Error ? error.message : String(error)).slice(0, 200);
          await new Promise((resolve) => setTimeout(resolve, 2_000 * (i + 1)));
        }
      }
      return { status: "failed", error: lastError };
    };
    const next = this.queue.then(run, run);
    this.queue = next;
    return next;
  }
}
