import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { X402Gate, X402PaidReceipt } from "@onlyagents/hedera";

/**
 * Minimal HTTP API. One paid route, gated by x402; everything else is 404.
 * Payment headers are never logged.
 */

export interface ApiServerOptions {
  readonly gate: X402Gate;
  /** Path of the paid resource, e.g. `/v1/x402-proof`. */
  readonly paidPath: string;
  /** Produce the resource for a payment the gate has confirmed on the Mirror Node. */
  readonly onPaid: (receipt: X402PaidReceipt) => unknown;
}

const EXPOSED_HEADERS = "PAYMENT-REQUIRED, PAYMENT-RESPONSE";

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  headers: Readonly<Record<string, string>> = {},
): void {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "access-control-expose-headers": EXPOSED_HEADERS,
    ...headers,
  });
  res.end(JSON.stringify(body, (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v)));
}

async function route(options: ApiServerOptions, req: IncomingMessage, res: ServerResponse) {
  const path = new URL(req.url ?? "/", "http://localhost").pathname;
  if (path !== options.paidPath) {
    sendJson(res, 404, { error: "not_found" });
    return;
  }
  if (req.method !== "GET") {
    sendJson(res, 405, { error: "method_not_allowed" });
    return;
  }

  const header = req.headers["payment-signature"];
  const outcome = await options.gate.handle(Array.isArray(header) ? header[0] : header);
  switch (outcome.kind) {
    case "payment-required":
      sendJson(res, 402, outcome.body, outcome.headers);
      return;
    case "rejected":
      sendJson(res, 402, { ...outcome.body, detail: outcome.detail }, outcome.headers);
      return;
    case "unavailable":
      sendJson(res, 503, { error: "payment_service_unavailable", detail: outcome.detail });
      return;
    case "paid":
      sendJson(res, 200, options.onPaid(outcome.receipt), outcome.headers);
      return;
  }
}

export function createApiServer(options: ApiServerOptions): Server {
  return createServer((req, res) => {
    route(options, req, res).catch(() => {
      if (!res.headersSent) sendJson(res, 500, { error: "internal_error" });
      else res.end();
    });
  });
}
