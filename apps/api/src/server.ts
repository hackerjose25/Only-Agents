import { createServer, type Server, type ServerResponse } from "node:http";

/**
 * Minimal HTTP router. Handlers return a status, headers and a JSON or HTML
 * body. Payment headers are never logged. Any handler error is a 500 with no
 * internal detail.
 */

export interface ApiRequest {
  readonly method: string;
  readonly url: URL;
  readonly header: (name: string) => string | undefined;
}

export interface ApiResponse {
  readonly status: number;
  readonly headers?: Readonly<Record<string, string>>;
  readonly json?: unknown;
  readonly html?: string;
  readonly text?: string;
}

export interface Route {
  readonly method: "GET";
  /** Exact path, or a prefix ending in `/*`. */
  readonly path: string;
  readonly handle: (req: ApiRequest) => Promise<ApiResponse>;
}

const EXPOSED_HEADERS = "PAYMENT-REQUIRED, PAYMENT-RESPONSE";

const stringify = (body: unknown) =>
  JSON.stringify(body, (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v), 2);

function send(res: ServerResponse, out: ApiResponse): void {
  const isHtml = out.html !== undefined;
  const isText = out.text !== undefined;
  res.writeHead(out.status, {
    "content-type":
      out.headers?.["content-type"] ??
      (isHtml
        ? "text/html; charset=utf-8"
        : isText
          ? "text/plain; charset=utf-8"
          : "application/json; charset=utf-8"),
    "cache-control": "no-store",
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "PAYMENT-SIGNATURE, Content-Type",
    "access-control-allow-methods": "GET, OPTIONS",
    "access-control-expose-headers": EXPOSED_HEADERS,
    "x-content-type-options": "nosniff",
    ...(isHtml
      ? {
          "content-security-policy":
            "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'",
        }
      : {}),
    ...out.headers,
  });
  res.end(isHtml ? out.html : isText ? out.text : stringify(out.json ?? {}));
}

function match(route: Route, path: string): boolean {
  return route.path.endsWith("/*")
    ? path.startsWith(route.path.slice(0, -1)) && path.length > route.path.length - 1
    : path === route.path;
}

export function createApiServer(routes: readonly Route[]): Server {
  return createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (req.method === "OPTIONS") {
      send(res, { status: 204 });
      return;
    }
    const route = routes.find((r) => match(r, url.pathname));
    if (!route) {
      send(res, { status: 404, json: { error: "not_found" } });
      return;
    }
    if (req.method !== route.method) {
      send(res, { status: 405, json: { error: "method_not_allowed" } });
      return;
    }
    const header = (name: string) => {
      const value = req.headers[name.toLowerCase()];
      return Array.isArray(value) ? value[0] : value;
    };
    route
      .handle({ method: req.method, url, header })
      .then((out) => {
        send(res, out);
      })
      .catch(() => {
        if (!res.headersSent) send(res, { status: 500, json: { error: "internal_error" } });
        else res.end();
      });
  });
}
