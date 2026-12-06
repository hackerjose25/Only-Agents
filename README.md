# OnlyAgents

**An autonomous research business where the only employees are agents, and the books are open.**

A Research Agent sells paid research briefs to external customers through x402 on Hedera. To produce each brief it hires a Data Agent for market/price data and pays it in HBAR, pays for its own metered model inference, and publishes an evidence-backed revenue/cost ledger to the Hedera Consensus Service (HCS). Both agents are discovered and verified at runtime through live ENS subnames on Sepolia.

> **Status: local end-to-end paid happy path verified; no permanent deployment.** Both agents have live ENS records on Sepolia, Hedera testnet accounts and an HCS audit topic. Temporary `agent-endpoint[web]` records point to the local Cloudflare Quick Tunnel; they stop working when the tunnel ends. One brief was purchased by a user-confirmed independent customer: the 2 HBAR payment and 0.2 HBAR Data Agent subcontract were independently confirmed, the brief was delivered, and HCS recorded the events. The ledger counts the verified buyer payment as external revenue; customer independence is based on the user's confirmation, since account ownership is not established by the transfer record. Gemini usage was on the free tier (0 USD cost). Browser-wallet checkout with HashPack now settles live (2026-12-06): a 2 HBAR payment from a builder test account was confirmed and its brief delivered, after fixing a WalletConnect signing bug (the wallet was signing a re-encoded transaction body). That payment is a checkout test, not external revenue. Localhost is permitted by Reown; other app origins need to be allowlisted. No paid-tier inference charge, live refund, or permanent deployment has been verified. See [docs/verification-matrix.md](docs/verification-matrix.md) and [docs/evidence-log.md](docs/evidence-log.md).

## Why it matters
Agents can't run businesses unless other parties can **find** them, **trust** who they are, and **check** what they earned and spent.
- **ENS** gives each agent a name. Its endpoint, capabilities, Hedera account and payment preference are read from live records before anyone pays it.
- **Hedera** settles the payments: the customer pays the Research Agent through x402, and the Research Agent pays the Data Agent in HBAR.
- **HCS** keeps an ordered, public audit trail of business events, each linked to the underlying transaction.

## What's new
Most "agent marketplace" projects list agents and leave trust to the buyer. OnlyAgents is a single agent business that can be checked end to end:
- **Verify before paying.** The customer, and the Research Agent when it hires the Data Agent, resolve live ENS records and refuse to pay if they don't check out.
- **Agents pay agents.** The Research Agent buys its own inputs in HBAR under fixed spending limits. Every payment is confirmed on the Mirror Node before work continues.
- **Open books.** Each revenue and cost line links to a Hedera transaction and an HCS event, so anyone can check whether the agent is actually profitable.

## The business loop
1. A customer resolves the Research Agent's ENS name and checks its records.
2. The customer requests a brief, gets a price, and pays through x402 on Hedera.
3. The payment is verified independently before any costly work starts.
4. The Research Agent resolves the Data Agent's ENS name, gets a quote, and buys the data it needs.
5. The Research Agent pays the Data Agent in HBAR under fixed spending limits.
6. The Research Agent calls the model provider and records the actual usage and charge.
7. The brief is delivered with source attribution and stated limitations.
8. Revenue and costs are reconciled against transaction evidence, and the events are published to HCS.

If ENS resolution, record checks, payment verification or a required chain service fails, the operation stops. There is no hardcoded fallback.

## Product definition
Decided 2026-12-04 (reasons in [history.md](history.md)):

| Decision | Value |
|---|---|
| Market covered by briefs | Hedera ecosystem tokens: HBAR, SAUCE, PACK, USDC |
| What a brief contains | Under 220 words, from one market snapshot only: Summary, Price and range, Momentum, Liquidity and size, Source agreement, Caveats. Delivered with the snapshot, sources, attribution, limitations and payment evidence. Not financial advice. |
| Customer price per brief | 2 HBAR = `200000000` tinybars, native HBAR (`0.0.0`) via x402 on `hedera:testnet` |
| Data Agent's upstream data source | CoinGecko `/coins/markets` (keyless or demo key; attribution shown) and SaucerSwap `/tokens/{id}`; cross-source spread reported; quotes older than 15 minutes refused |
| Data Agent price per request | 0.2 HBAR = `20000000` tinybars; the Research Agent refuses quotes above `30000000` |
| Model provider and model | Google Gemini API, `gemini-3.5-flash-lite`, thinking level `LOW`. Tokens are provider-reported. Recorded cost depends on `LLM_BILLING_TIER`: `free` = $0 (the free tier bills nothing, so no list-price estimate is shown as a cost); `paid` = tokens × list price ($0.30 / $2.50 per million input/output tokens, thinking billed as output), billed off-chain in USD. No silent model fallback. |
| Refund policy | Any failure after the customer's payment is confirmed (data purchase, stale data, model error) refunds the full price in HBAR to the paying account, verified on the Mirror Node. A failed refund is shown as `REFUND_FAILED`, never hidden. |

## Economics, honestly
- **Revenue** is counted only when a verified payment from an external customer is received. Payments the builders make to themselves don't count.
- **Data costs** are real HBAR transfers to the Data Agent, each with a HashScan link.
- **Inference costs** are the provider's actual charges, labelled with how they were actually paid. If they were paid off-chain in USD, the ledger says so.
- **Net result** is reported per currency. A combined figure is shown only with a disclosed conversion rate, source and timestamp.
- **HCS events** record that something happened. They do not by themselves prove a payment settled.

Details: [docs/economic-model.md](docs/economic-model.md).

## Network impact
Each delivered brief creates **5 Hedera transactions**: the customer's x402 payment, the Research-to-Data HBAR payment, and 3 HCS audit messages (revenue, data cost, inference). A refund adds one transfer and one HCS message. Each new customer needs a Hedera account and a wallet (HashPack through WalletConnect). For example, 1,000 briefs a day would mean about 5,000 transactions a day. This is an estimate from the design, not measured traffic.

Business model: [docs/business-model.md](docs/business-model.md). Roadmap, go-to-market and feedback cycles: [docs/roadmap.md](docs/roadmap.md).

## Networks
| Component | Network |
|---|---|
| ENS identity | Sepolia |
| Payments and HCS | Hedera testnet |

Mainnet is not used without explicit approval. Whether the Hedera track requires mainnet is an open question (see [hackathon.md](hackathon.md)).

## Hackathon tracks
- **Core:** ENS: Best Integration of AI Agents with ENSv2
- **Core:** Hedera: Most Profitable Agent
- **Stretch:** Hedera: Smartest DeFi Agent (only after the core loop works)
- **Deferred:** Bloxchain

## Repository guide
| File | Purpose |
|---|---|
| [AGENTS.md](AGENTS.md) | Rules for coding agents working in this repo |
| [agent.md](agent.md) | Product and agent specification |
| [hackathon.md](hackathon.md) | Track requirements and submission plan |
| [workstructure.md](workstructure.md) | Milestones M0–M9 and acceptance gates |
| [history.md](history.md) | Decision and build log |
| [docs/architecture.md](docs/architecture.md) | Components, trust boundaries, core flow |
| [docs/ens-records.md](docs/ens-records.md) | ENS record schema for agent discovery |
| [docs/economic-model.md](docs/economic-model.md) | Ledger events, fields and status rules |
| [docs/security.md](docs/security.md) | Security controls |
| [docs/verification-matrix.md](docs/verification-matrix.md) | What is verified, and how |
| [docs/evidence-log.md](docs/evidence-log.md) | Transaction and ENS evidence |
| [docs/demo-script.md](docs/demo-script.md) | Demo outline |

## Setup
Requirements: Node.js 22.12 or later, pnpm 9 (`corepack enable` provides it).

```bash
pnpm install
cp .env.example .env   # fill in values locally; never commit .env
pnpm check             # format check, lint, typecheck, tests, build
```

Individual scripts: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm format`.

Run the service locally (needs every key in `.env`, including `LLM_API_KEY`, `LLM_BILLING_TIER`, `PUBLIC_BASE_URL`, and `LEDGER_START_SECONDS`; it refuses to start otherwise): `pnpm start`. `LEDGER_START_SECONDS` is the required Unix-second lower bound for network-fee history; set it to the start of the accounting period rather than querying all account history. Publish the endpoint in ENS only when you have a stable public HTTPS service URL: `pnpm ens write-records`. Buy a brief as a customer: `BUYER_ACCOUNT_ID=… BUYER_PRIVATE_KEY=… pnpm buy HBAR`. Deploy: `Dockerfile` and [render.yaml](render.yaml) (needs a paid instance for the persistent disk). In Render, create a Blueprint from this repository, configure the `sync: false` secret variables in the dashboard, create a stable HTTPS service URL, set `PUBLIC_BASE_URL` to that URL, and then deploy. `/var/data` is the only persistent application state mount; local `data/` and `.env` are excluded from the Docker image. Once deployed, run `pnpm ens write-records` locally from the private environment to publish the live endpoint only after the HTTPS health check passes.

For a local HTTPS preview, install `cloudflared` and run `npm run dev` (or `pnpm dev`). It starts a temporary Cloudflare Quick Tunnel to the local port, discovers its generated `https://*.trycloudflare.com` URL, and passes that URL to the API process without changing `.env`. Quick Tunnels are public and disappear when the command exits; they are for development only. Do not put `http://localhost:8080` in `PUBLIC_BASE_URL`, and do not publish a temporary tunnel URL to ENS unless you deliberately need an active, short-lived public test endpoint.

The local website introduction is served at `/`; live ENS discovery, preset research prompts and the evidence-backed ledger are at `/app`. The chat obtains the live x402 quote, then—when `WALLETCONNECT_PROJECT_ID` is configured and the app origin is allowed in the Reown dashboard—connects a Hedera testnet wallet. The customer must click **Confirm and pay** and approve the transaction in the wallet; the brief is rendered only after the x402 response and an independent Mirror Node check confirm settlement. Without that public setting, the chat stays quote-only. Use an active HTTPS Quick Tunnel when the ENS endpoint points to the temporary tunnel. This browser integration has passed local build and policy tests, but a live WalletConnect checkout has not yet been verified. No new payment was made during this implementation. The existing `pnpm buy <HBAR|SAUCE|PACK|USDC>` CLI remains available with buyer credentials configured locally.

Code so far: environment validation in `packages/shared`, and Hedera accounts, payments, Mirror Node checks and HCS audit events in `packages/hedera` (`pnpm m2 <command>`), ENS agent records and validated discovery in `packages/ens` (`pnpm ens <command>`), the x402 payment gate and buyer in `packages/hedera`, and a minimal paid HTTP endpoint in `apps/api` (`pnpm m3 supported|proof`; see `history.md`). Environment validation refuses `HEDERA_NETWORK=mainnet`, requires integer tinybar amounts, and never prints secret values in errors.

## Progress
| Milestone | Status |
|---|---|
| M0 Repository foundation | Done (2026-12-04) |
| M1 ENS live identity | Done for temporary local testing (2026-12-06): live, validated records include both temporary HTTPS endpoints; these become stale when the Quick Tunnel stops |
| M2 Hedera accounts and HCS | Done (2026-12-04): agent accounts, audit topic, verified test transfer and HCS event; payments are crash-safe (journalled transaction ID, reconcile before retry) |
| M3 x402 payment proof | Done (2026-12-04): native HBAR via the x402.org facilitator on `hedera:testnet`; paid, wrong-key, expired and replayed cases verified live (builder test payment, not revenue) |
| M4 Data Agent subcontracting | End-to-end testnet subcontract verified (2026-12-06): 0.2 HBAR paid and Mirror Node-confirmed during a local paid brief |
| M5 Customer revenue and inference metering | Local happy path verified (2026-12-06): user-confirmed independent customer paid 2 HBAR; buyer independence is attested by the user, while settlement is independently confirmed. Gemini was free-tier; paid-tier provider billing remains unverified |
| M6 Ledger and HCS audit | Live job reconciled from Mirror Node and HCS (2026-12-06); the verified buyer payment is shown as external revenue based on the user's counterparty confirmation |
| M7 Customer experience and hardening | Local paid brief delivered (2026-12-06); browser HashPack checkout settled live (2026-12-06); live refund/failure paths remain to verify |
| M8 Deploy, demo, submit | Deployment files ready; not deployed |

## License
[MIT](LICENSE)
