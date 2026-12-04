# AGENTS.md — Codex Repository Instructions

Read `HANDOFF.md` first (current state and next tasks), then `README.md`, `agent.md`, `hackathon.md`, `workstructure.md`, and `history.md` before significant work. The finalized project README is the product source of truth. These files explain how to implement it; never silently change its scope.

## Product in one sentence
OnlyAgents is an autonomous research business: a Research Agent sells paid briefs to external customers through x402 on Hedera, subcontracts market/price data from a Data Agent and pays it in HBAR, pays for its own metered inference, and exposes an evidence-backed revenue/cost ledger whose events are published to HCS. Both agents are discovered and verified through live ENS subnames on Sepolia.

## Non-negotiable constraints
- Build the hackathon implementation in this fresh repository. Do not claim old work was newly built, falsify history, or rewrite commits to misrepresent development.
- ENS is runtime identity/discovery, not decoration. Resolve the agent's live ENS records before trusting its endpoint, capabilities, Hedera account, or payment preferences.
- Fail closed if ENS resolution, record validation, endpoint verification, payment verification, or required chain services fail. Never fall back to hardcoded agent names, endpoints, account IDs, capabilities, or payment preferences. The ENS parent name may be set in configuration (`ENS_PARENT_NAME`) as the starting point for discovery; everything else about an agent must come from its live ENS records.
- No simulated/fake transactions, fake external customers, fabricated revenue, or estimated inference cost presented as a paid cost.
- Distinguish on-chain payments from off-chain provider billing. Never claim an inference provider was paid in HBAR unless an actual HBAR payment occurred.
- HCS is an audit/event record. It does not itself prove that an underlying payment settled.
- Testnet first: ENS Sepolia and Hedera testnet. Do not use mainnet or real funds without explicit user approval.
- No generic marketplace, Uniswap, standalone ARGUS, or Bloxchain in the core MVP. Smartest DeFi is stretch-only after the profitable loop works. Bloxchain remains deferred until its supported networks and official deployments are verified.
- Do not claim Bloxchain governs native Hedera transfers.
- Keep private keys, seed phrases, API keys, payment headers, and credentials out of source control, logs, screenshots, LLM prompts, and documentation.
- Never invent SDK APIs, contract addresses, ENS record keys, facilitator capabilities, network support, or explorer URLs. Verify official current documentation first.

## Engineering requirements
- Prefer TypeScript with strict type checking.
- Validate all external inputs and chain records at boundaries (Zod or equivalent).
- Use integer base units for money (HBAR tinybars; token smallest units). Never use floating-point arithmetic for financial amounts.
- Preserve currency and network labels. Never add HBAR and USD without a documented conversion source, rate, and timestamp.
- Keep signing in deterministic server-side code. LLM output is untrusted and cannot sign, choose arbitrary destinations, or bypass spend controls.
- Apply per-request and daily spend caps, allowlisted destinations, timeouts, idempotency, replay protection, and explicit state transitions.
- A payment is confirmed only after independent network/receipt verification. A local database row is not proof.
- A ledger item must link to its source evidence: Hedera transaction, Mirror Node result, HCS message, or clearly labelled off-chain provider usage/invoice evidence.
- Never silently enable mock mode. Test fixtures must be clearly test-only and impossible to mistake for production.

## Codex execution protocol
For every task:
1. Read the relevant docs and inspect the actual repository state.
2. State the milestone and acceptance criteria.
3. Verify current official docs for the integration being touched.
4. Identify assumptions, blockers, network, SDK versions, and security impact.
5. Implement the smallest complete slice; do not build unrelated features.
6. Run relevant tests, typecheck, lint, and build.
7. Update `history.md`, verification matrix, evidence log, and README status as appropriate.
8. Report changed files, commands/results, evidence, limitations, and the next smallest task.

## Definition of done
A task is complete only when its acceptance criteria pass, tests pass, documentation is updated, and chain-dependent claims have reproducible evidence. If credentials, test funds, external service support, or deployment details are missing, report the blocker rather than faking success.
