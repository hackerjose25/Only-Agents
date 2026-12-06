import type { AgentRecords } from "@onlyagents/ens";
import type { X402Gate, X402GateOutcome, X402PaidReceipt } from "@onlyagents/hedera";
import { buildLedger, type Ledger, type LedgerOptions } from "./ledger.js";
import { ASSET_SYMBOLS, parseAsset } from "./market/assets.js";
import { DataSourceError, type MarketSources } from "./market/sources.js";
import { renderHomePage, renderPage, type PageContext } from "./page.js";
import { JobFailedError, type JobStore, type ResearchService } from "./research/job.js";
import type { ApiResponse, Route } from "./server.js";

/**
 * Routes of the OnlyAgents service. Both agents run in this one process for the
 * hackathon deployment, each with its own Hedera account, ENS name, price and
 * x402 gate. The Research Agent still reaches the Data Agent only through the
 * endpoint and account it reads from the Data Agent's live ENS records.
 */

export const HASHSCAN = "https://hashscan.io/testnet";

export interface AppDeps {
  readonly dataGate: X402Gate;
  readonly researchGate: X402Gate;
  readonly market: MarketSources;
  readonly research: Pick<ResearchService, "run">;
  readonly jobs: JobStore;
  readonly ledger: LedgerOptions;
  /** Live ENS discovery of both agents, for display. */
  readonly discover: () => Promise<{ research: AgentRecords; data: AgentRecords }>;
  readonly page: Omit<PageContext, "assets">;
  readonly checkoutAssets: {
    readonly checkout: string;
    readonly wallet: string;
  };
}

function gateResponse(outcome: Exclude<X402GateOutcome, { kind: "paid" }>): ApiResponse {
  if (outcome.kind === "unavailable") {
    return { status: 503, json: { error: "payment_service_unavailable", detail: outcome.detail } };
  }
  if (outcome.kind === "rejected") {
    return {
      status: 402,
      headers: outcome.headers,
      json: { ...outcome.body, detail: outcome.detail },
    };
  }
  return { status: 402, headers: outcome.headers, json: outcome.body };
}

const txLink = (consensus: string) => `${HASHSCAN}/transaction/${consensus}`;

function paymentEvidence(receipt: X402PaidReceipt) {
  return {
    transactionId: receipt.transactionId,
    payer: receipt.payer,
    payTo: receipt.payTo,
    amountTinybars: receipt.amountTinybars.toString(),
    consensusTimestamp: receipt.consensusTimestamp,
    hashscan: txLink(receipt.consensusTimestamp),
    network: "hedera:testnet",
  };
}

export function createRoutes(deps: AppDeps): Route[] {
  let ledgerCache: { at: number; value: Promise<Ledger> } | undefined;
  const ledger = () => {
    if (!ledgerCache || Date.now() - ledgerCache.at > 30_000) {
      const value = buildLedger(deps.ledger);
      ledgerCache = { at: Date.now(), value };
      value.catch(() => {
        ledgerCache = undefined;
      });
    }
    return ledgerCache.value;
  };

  return [
    {
      method: "GET",
      path: "/",
      handle: () => Promise.resolve({ status: 200, html: renderHomePage() }),
    },
    {
      method: "GET",
      path: "/app",
      handle: () =>
        Promise.resolve({
          status: 200,
          headers: {
            "content-security-policy": [
              "default-src 'self'",
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
              "script-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob: https://walletconnect.org https://walletconnect.com https://secure.walletconnect.com https://secure.walletconnect.org https://explorer-api.walletconnect.com https://tokens-data.1inch.io https://tokens.1inch.io https://ipfs.io https://cdn.zerion.io",
              "font-src 'self' https://fonts.gstatic.com https://fonts.reown.com",
              [
                "connect-src 'self'",
                deps.page.researchEndpointOrigin,
                new URL(deps.page.mirrorNodeUrl).origin,
                "https://rpc.walletconnect.com",
                "https://rpc.walletconnect.org",
                "https://explorer-api.walletconnect.com",
                "https://relay.walletconnect.com",
                "https://relay.walletconnect.org",
                "wss://relay.walletconnect.com",
                "wss://relay.walletconnect.org",
                "https://pulse.walletconnect.com",
                "https://pulse.walletconnect.org",
                "https://api.web3modal.com",
                "https://api.web3modal.org",
                "https://keys.walletconnect.com",
                "https://keys.walletconnect.org",
                "https://notify.walletconnect.com",
                "https://notify.walletconnect.org",
                "https://echo.walletconnect.com",
                "https://echo.walletconnect.org",
                "https://push.walletconnect.com",
                "https://push.walletconnect.org",
                "wss://www.walletlink.org",
                "https://cca-lite.coinbase.com",
              ].join(" "),
              "frame-src 'self' https://verify.walletconnect.com https://verify.walletconnect.org https://secure.walletconnect.com https://secure.walletconnect.org",
            ].join("; "),
          },
          html: renderPage(deps.page),
        }),
    },
    {
      method: "GET",
      path: "/assets/checkout.js",
      handle: () =>
        Promise.resolve({
          status: 200,
          headers: { "content-type": "text/javascript; charset=utf-8" },
          text: deps.checkoutAssets.checkout,
        }),
    },
    {
      method: "GET",
      path: "/assets/wallet.js",
      handle: () =>
        Promise.resolve({
          status: 200,
          headers: { "content-type": "text/javascript; charset=utf-8" },
          text: deps.checkoutAssets.wallet,
        }),
    },
    {
      method: "GET",
      path: "/health",
      handle: () => Promise.resolve({ status: 200, json: { ok: true } }),
    },
    {
      method: "GET",
      path: "/agents",
      handle: async () => {
        try {
          const { research, data } = await deps.discover();
          const view = (a: AgentRecords) => ({
            name: a.name,
            context: a.context,
            endpoint: a.endpoint?.href ?? null,
            capabilities: a.capabilities,
            hederaAccountId: a.hederaAccountId,
            payment: a.payment,
          });
          return {
            status: 200,
            json: { source: "live ENS (Sepolia)", research: view(research), data: view(data) },
          };
        } catch (error) {
          return {
            status: 502,
            json: {
              error: "ens_discovery_failed",
              detail: error instanceof Error ? error.message : "unknown",
            },
          };
        }
      },
    },
    {
      method: "GET",
      path: "/ledger",
      handle: async () => {
        try {
          return { status: 200, json: await ledger() };
        } catch (error) {
          return {
            status: 503,
            json: {
              error: "ledger_unavailable",
              detail: error instanceof Error ? error.message : "unknown",
            },
          };
        }
      },
    },
    {
      method: "GET",
      path: "/data/snapshot",
      handle: async (req) => {
        const asset = parseAsset(req.url.searchParams.get("asset"));
        if (!asset) return { status: 400, json: { error: "unknown_asset", assets: ASSET_SYMBOLS } };
        const header = req.header("payment-signature");
        if (!header)
          return gateResponse(
            (await deps.dataGate.handle(undefined)) as Exclude<X402GateOutcome, { kind: "paid" }>,
          );
        // Fetch before taking payment: if the sources fail, no money moves.
        let snapshot;
        try {
          snapshot = await deps.market.snapshot(asset);
        } catch (error) {
          const detail = error instanceof DataSourceError ? error.message : "data source failure";
          return { status: 503, json: { error: "data_source_unavailable", detail } };
        }
        const outcome = await deps.dataGate.handle(header);
        if (outcome.kind !== "paid") return gateResponse(outcome);
        return { status: 200, headers: outcome.headers, json: snapshot };
      },
    },
    {
      method: "GET",
      path: "/research/brief",
      handle: async (req) => {
        const asset = parseAsset(req.url.searchParams.get("asset"));
        if (!asset) return { status: 400, json: { error: "unknown_asset", assets: ASSET_SYMBOLS } };
        const outcome = await deps.researchGate.handle(req.header("payment-signature"));
        if (outcome.kind !== "paid") return gateResponse(outcome);
        try {
          const { job, brief, snapshot } = await deps.research.run(asset, outcome.receipt);
          return {
            status: 200,
            headers: outcome.headers,
            json: {
              jobId: job.jobId,
              asset,
              brief,
              data: snapshot,
              attribution: snapshot.attribution,
              sources: [snapshot.coingecko.sourceUrl, snapshot.saucerswap.sourceUrl],
              limitations: [
                ...snapshot.limitations,
                "Written by a language model from the snapshot only. Not financial advice.",
              ],
              evidence: {
                customerPayment: paymentEvidence(outcome.receipt),
                dataPurchase: job.data
                  ? { ...job.data, hashscan: txLink(job.data.consensusTimestamp) }
                  : null,
                inference: job.inference
                  ? { ...job.inference, billing: "off-chain USD, provider-reported usage" }
                  : null,
                status: `/research/jobs/${job.jobId}`,
              },
            },
          };
        } catch (error) {
          if (error instanceof JobFailedError) {
            const job = error.job;
            return {
              status: 502,
              headers: outcome.headers,
              json: {
                error: "brief_failed",
                detail: error.message,
                jobId: job.jobId,
                state: job.state,
                refund: job.refund
                  ? { ...job.refund, hashscan: txLink(job.refund.consensusTimestamp) }
                  : null,
                customerPayment: paymentEvidence(outcome.receipt),
              },
            };
          }
          throw error;
        }
      },
    },
    {
      method: "GET",
      path: "/research/jobs/*",
      handle: (req) => {
        const id = req.url.pathname.split("/").pop() ?? "";
        const job = /^[0-9a-f-]{36}$/.test(id) ? deps.jobs.get(id) : undefined;
        return Promise.resolve(
          job ? { status: 200, json: job } : { status: 404, json: { error: "unknown_job" } },
        );
      },
    },
  ];
}
