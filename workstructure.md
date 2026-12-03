# OnlyAgents — Work Structure and Milestone Plan

## Roles
- Human developer: owns product decisions, accounts, API credentials, sponsor communication, external customer recruitment and approval of any mainnet use.
- Codex: inspects, plans, implements, tests, documents and reports work inside the repository.
- Research Agent and Data Agent: application services with narrowly defined roles; neither is allowed to bypass deterministic payment/security controls.

## Proposed repository structure
```text
/
├── AGENTS.md
├── README.md
├── agent.md
├── history.md
├── hackathon.md
├── workstructure.md
├── .env.example
├── .gitignore
├── package.json
├── pnpm-workspace.yaml
├── apps/
│   ├── web/                 # Customer discovery, checkout, brief and ledger UI
│   └── api/                 # API, x402 endpoints and orchestration
├── agents/
│   ├── research/            # Research Agent service
│   └── data/                # Data Agent service
├── packages/
│   ├── shared/              # Types, schemas, errors and config
│   ├── ens/                 # ENS resolver, record parser and subname tooling
│   ├── hedera/              # Accounts, HBAR payments, x402, Mirror Node and HCS
│   └── economics/           # Metering, ledger, reconciliation and profit
├── docs/
│   ├── architecture.md
│   ├── verification-matrix.md
│   ├── security.md
│   ├── economic-model.md
│   ├── evidence-log.md
│   ├── demo-script.md
│   └── decisions/
└── tests/
    ├── integration/
    └── e2e/
```
Create only what the current milestone needs. Avoid empty abstractions and premature microservices.

## Milestones and acceptance gates

### M0 — Fresh repository foundation
- Inspect and confirm the repo is fresh.
- Choose package manager/runtime and record versions.
- Set up TypeScript, lint, format, typecheck, tests and environment validation.
- Add `.gitignore` and `.env.example` with names only.
- Gate: clean install/build/test; no secrets committed.

### M1 — ENS integration feasibility and live identity
- Verify current ENSv2 Sepolia deployment and official subname registration/resolver APIs.
- Verify exact record standards/keys for endpoint, capabilities, Hedera account and payment preference.
- Configure parent namespace and Research/Data subnames.
- Publish live records and implement runtime resolver with schema validation.
- Verify record account matches intended Hedera destination.
- Test missing name, resolver failure, malformed records, account mismatch and endpoint failure.
- Gate: two real Sepolia subnames resolve and the app consumes resolved records; no hardcoded fallback.

### M2 — Hedera account and audit foundation
- Create/use separate Research and Data Agent Hedera testnet accounts.
- Establish safe server-side signing boundary and spend limits.
- Create HCS topic.
- Verify Mirror Node transaction lookup and finality semantics.
- Execute a real HBAR testnet transfer and publish a test HCS event.
- Gate: transaction and HCS event have reproducible evidence.

### M3 — x402 compatibility proof
- Verify the current facilitator `/supported` endpoint and exact Hedera network/asset support.
- Confirm whether the intended payment is native HBAR or an HTS token; do not assume.
- Implement a paid endpoint and verify the settlement/receipt server-side.
- Test successful, rejected, expired and replayed payment flows.
- Gate: one real testnet x402 payment succeeds and is independently verified, or a documented blocker and approved alternative is recorded.

### M4 — Data Agent subcontracting
- Define a narrow data product, response schema, quote and pricing.
- Research Agent discovers Data Agent through ENS.
- Validate quote, endpoint, response provenance, timestamp and capability.
- Pay Data Agent in HBAR under spend caps and verify transaction.
- Gate: real Research-to-Data payment with HashScan/Mirror Node evidence.

### M5 — Research Agent, inference metering and customer revenue
- Define one useful research brief and customer price.
- Research Agent receives a real external customer payment through verified x402.
- Meter actual model usage and record provider charge evidence.
- Deliver the brief with source attribution.
- Clearly label inference payment rail; do not claim it was paid from Hedera earnings unless proven.
- Gate: external revenue and actual paid input exist; no builder self-payment counted as external revenue.

### M6 — Economics ledger and HCS
- Reconcile customer revenue and HBAR subcontract transfers from chain evidence.
- Record inference charges separately by currency/payment rail.
- Calculate net result without mixing currencies.
- Publish ordered ledger/business events to HCS.
- Expose HashScan transaction links and HCS topic/sequence evidence.
- Gate: displayed figures reconcile to evidence; HCS audit publication status is independently shown.

### M7 — Customer experience and hardening
- ENS-first agent discovery and verification.
- Quote, checkout, payment verification, brief delivery and evidence-backed ledger.
- Network labels and truthful statuses.
- Failure UX for ENS, facilitator, Hedera, data provider and HCS outages.
- Rate limits, idempotency, spend controls, logging hygiene and tests.
- Gate: end-to-end happy path and key failure paths work.

### M8 — Deploy, demo and submit
- Deploy a working public demo.
- Complete public README, setup, architecture, economics and evidence.
- Record demo to current official requirements.
- Confirm all track-specific requirements and deadline.
- Gate: submission checklist complete.

### M9 — Optional stretch
- Smartest DeFi only after M8 core loop is secure and the chosen protocol/action is verified.
- Bloxchain only after official network/deployment compatibility and a meaningful use case are proven.
- Stretch work must not break or delay the core product.

## Daily Codex loop
1. Pick one small task from the current milestone.
2. Inspect repository and relevant docs.
3. Verify official integration documentation.
4. Present a plan and acceptance criteria.
5. Implement only the approved scope.
6. Run tests, typecheck, lint and build.
7. Review diff and security implications.
8. Update history, verification matrix and evidence log.
9. Commit with a truthful message.
10. Report outcome, evidence, blockers and next task.

## First Codex task
Inspect the fresh repository. Do not implement integrations yet. Propose the minimal M0 scaffold, identify the exact runtime/package-manager versions, create only foundational files, and ensure clean install/typecheck/test/build scripts. Then stop and report.
