# OnlyAgents

**An autonomous research business where the only employees are agents, and the books are open.**

A Research Agent sells paid research briefs to external customers through x402 on Hedera. To produce each brief it hires a Data Agent for market/price data and pays it in HBAR, pays for its own metered model inference, and publishes an evidence-backed revenue/cost ledger to the Hedera Consensus Service (HCS). Both agents are discovered and verified at runtime through live ENS subnames on Sepolia.

> **Status: early build.** Project foundation is set up, both agents have live ENS records on Sepolia, the agents' Hedera testnet accounts and audit topic exist, and an x402 payment in native HBAR has been settled and independently verified on testnet (a builder test payment, not revenue). No external customer payments or agent services exist yet. Every integration below is unverified until it appears in [docs/verification-matrix.md](docs/verification-matrix.md) and [docs/evidence-log.md](docs/evidence-log.md) with real evidence.

## Why it matters
Agents can't run businesses unless other parties can **find** them, **trust** who they are, and **check** what they earned and spent.
- **ENS** gives each agent a name. Its endpoint, capabilities, Hedera account and payment preference are read from live records before anyone pays it.
- **Hedera** settles the payments: the customer pays the Research Agent through x402, and the Research Agent pays the Data Agent in HBAR.
- **HCS** keeps an ordered, public audit trail of business events, each linked to the underlying transaction.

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
These decisions are still open and must be filled in before M4/M5:

| Decision | Value |
|---|---|
| Market covered by briefs | **TBD** |
| What a brief contains | **TBD** |
| Customer price per brief | **TBD** (asset and amount in base units) |
| Data Agent's upstream data source | **TBD** (must be a real, citable source) |
| Data Agent price per request | **TBD** (HBAR, in tinybars) |
| Model provider and model | **TBD** |
| Refund policy | Proposed default in [agent.md](agent.md#failure-and-refund-policy) (to be confirmed) |

## Economics, honestly
- **Revenue** is counted only when a verified payment from an external customer is received. Payments the builders make to themselves don't count.
- **Data costs** are real HBAR transfers to the Data Agent, each with a HashScan link.
- **Inference costs** are the provider's actual charges, labelled with how they were actually paid. If they were paid off-chain in USD, the ledger says so.
- **Net result** is reported per currency. A combined figure is shown only with a disclosed conversion rate, source and timestamp.
- **HCS events** record that something happened. They do not by themselves prove a payment settled.

Details: [docs/economic-model.md](docs/economic-model.md).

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

Code so far: environment validation in `packages/shared`, and Hedera accounts, payments, Mirror Node checks and HCS audit events in `packages/hedera` (`pnpm m2 <command>`), ENS agent records and validated discovery in `packages/ens` (`pnpm ens <command>`), the x402 payment gate and buyer in `packages/hedera`, and a minimal paid HTTP endpoint in `apps/api` (`pnpm m3 supported|proof`; see `history.md`). Environment validation refuses `HEDERA_NETWORK=mainnet`, requires integer tinybar amounts, and never prints secret values in errors.

## Progress
| Milestone | Status |
|---|---|
| M0 Repository foundation | Done (2026-12-04) |
| M1 ENS live identity | Mostly done (2026-12-04): `research.onlyagents.eth` and `data.onlyagents.eth` carry live, validated records with their Hedera accounts; `agent-endpoint[web]` waits for deployed APIs |
| M2 Hedera accounts and HCS | Done (2026-12-04): agent accounts, audit topic, verified test transfer and HCS event; payments are crash-safe (journalled transaction ID, reconcile before retry) |
| M3 x402 payment proof | Done (2026-12-04): native HBAR via the x402.org facilitator on `hedera:testnet`; paid, wrong-key, expired and replayed cases verified live (builder test payment, not revenue) |
| M4 Data Agent subcontracting | Not started |
| M5 Customer revenue and inference metering | Not started |
| M6 Ledger and HCS audit | Not started |
| M7 Customer experience and hardening | Not started |
| M8 Deploy, demo, submit | Not started |

## License
[MIT](LICENSE)
