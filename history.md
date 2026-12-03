# OnlyAgents — Decision and Implementation History

Newest entries go first. This is an honest record; do not backdate work or rewrite history to imply features existed earlier.

## 2026-12-04 — M2 Hedera accounts and audit foundation
- Added `packages/hedera` on `@hiero-ledger/sdk` 2.91.0: testnet-only client, ECDSA key parsing, key-controls-account check against the Mirror Node, Zod-validated Mirror Node client, deterministic spend policy (per-request cap, daily cap from Mirror Node history, minimum retained balance, destination allowlist), verified HBAR payment, audit topic creation, and a strict public HCS event schema that rejects unknown fields.
- `pnpm m2` script: `check-operator`, `create-accounts`, `create-topic`, `proof`. Generated keys are written to the local `.env` only, never printed, never overwritten.
- Testnet results (builder-funded, test only): Research Agent `0.0.11717855`, Data Agent `0.0.11717857`, audit topic `0.0.11717861`; 0.1 HBAR test transfer `0.0.11717855@1796326031.719044118` and HCS event seq 1, both confirmed on the Mirror Node by the script and again by direct REST queries.
- Spend caps in local `.env`: 1 HBAR per request, 5 HBAR per day, 10 HBAR minimum retained.
- Tests: 37/37; `pnpm check` passes.
- Limitations: the test transfer is not revenue or a data purchase; daily-cap check reads recent Mirror Node history, so payments not yet indexed (a few seconds) are not counted; no database or idempotency store yet.
- Next: M1 agent subnames and records, now that Hedera account IDs exist; then M3 x402.

## 2026-12-04 — M0 repository foundation
- Runtime: Node.js 22 (`.node-version`), pnpm 9.15.0 workspace (`packages/*`).
- Tooling: TypeScript 6.0.3 strict (plus `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), ESLint 10 with typescript-eslint 8.74 `strictTypeChecked`, Prettier 3.10, Vitest 5.1, Zod 4.6.
- Decision: TypeScript pinned to ~6.0 instead of 7.0.2 because typescript-eslint 8.74 supports `typescript >=4.8.4 <6.1.0`.
- Implemented `packages/shared` environment validation: format checks per variable, empty values treated as unset, `HEDERA_NETWORK` must be `testnet`, tinybar amounts parsed as bigint integers, `requireEnv` fails closed per component, errors never include values.
- Tests and commands: `pnpm install --frozen-lockfile` from clean, then `pnpm check` (format, lint, typecheck, 14/14 tests, build) all pass.
- No chain activity.
- Next: M2 Hedera testnet operator account (needs builder's Hedera portal account in local `.env`).

## 2026-12-04 — Parent ENS name registered on Sepolia
- Builder registered `onlyagents.eth` on Sepolia ENSv2 through the ENS Sepolia app (commit tx `0xf195c7aa…9457`, register tx `0xe98467cb…9c1c`).
- Verified from receipts and live resolution: owner `0x9cC4…099A`, resolver `0x8F04…5526` (Permissioned Resolver), expiry 2027-12-04.
- The app routed the transactions through a smart account it created for the wallet and paid gas in MockUSDC. The name itself is held by the wallet.
- Next: create `research.onlyagents.eth` and `data.onlyagents.eth` and write agent records (M1), after Hedera accounts exist.

## 2026-12-03 — ENS agent record schema (proposal)
- Read official ENSIP-5, 9, 25, 26, 27 and SLIP-44.
- Proposed schema in `docs/ens-records.md`: `class`=`Agent` (ENSIP-27), `agent-context` and `agent-endpoint[web]` (ENSIP-26), plus custom service keys `eth.<parent>.capabilities`, `.hedera-account`, `.payment` (ENSIP-5).
- Decision: Hedera account stored as text record `hedera:<network>:<account>`, because ENSIP-9 defines no Hedera encoding.
- Decision: ENSIP-25 / ERC-8004 not in core MVP.
- Decision: ENS free-text records are untrusted and never fed to the LLM as instructions.

## 2026-12-03 — Integration feasibility check (docs only)
- ENSv2 is deployed on Sepolia per official ENS docs; ENSv1 on Sepolia is legacy. Registration uses free MockUSDC. Subnames can share one Permissioned Resolver.
- Two x402 facilitators (x402.org and Blocky402) list `hedera:testnet` with scheme `exact` on their live `/supported` endpoints. Native HBAR acceptance not yet proven.
- No ENS AI-agent metadata standard found yet; ENSIP list still to check.
- Details and sources: `docs/verification-matrix.md`. No transactions made.

## 2026-12-03 — Documentation review and README
- Added `README.md` (status: planning; no code or transactions yet). Product decisions (market, brief contents, prices, data source, model provider) left as TBD.
- Added a proposed failure/refund policy to `agent.md`, pending product-owner confirmation.
- Expanded `.env.example`: ENS manager key, Mirror Node URL, spend caps, LLM provider/model, data source key.
- `docs/security.md`: HCS messages are public; never publish customer queries, brief content or personal data.
- `AGENTS.md`: clarified that configuring `ENS_PARENT_NAME` is allowed; agent records must still be resolved live.
- Kept the name OnlyAgents.
- Open questions for sponsors: Hedera testnet vs mainnet, external-customer definition, USD inference cost treatment, x402 Hedera facilitator; ENSv2 on Sepolia and agent record conventions.

## 2026-12-03 — Fresh-repository baseline
- Decision: build a fresh repository for the finalized ETHGlobal Agentic Markets concept.
- Product loop: Research Agent sells paid briefs to outside customers through x402 on Hedera.
- Subcontracting: Research Agent discovers a Data Agent through ENS and pays it in HBAR for market/price data.
- Operating costs: Research Agent meters its own model inference usage and records the actual cost and payment rail.
- Identity: both agents have ENS subnames on Sepolia with live records for endpoint, capabilities, Hedera account and payment preference.
- Discovery: app resolves and verifies agent records at runtime and fails closed on resolution/validation errors.
- Audit: revenue and cost business events are published to HCS with verifiable Hedera/HashScan evidence.
- Core tracks: ENS and Hedera Most Profitable Agent.
- Stretch: Hedera Smartest DeFi Agent only after the core loop works (target checkpoint: day 5).
- Deferred: Bloxchain, pending verification of officially supported networks and deployment compatibility.
- Excluded from core: generic marketplace scope, Uniswap and standalone ARGUS.

## Decision record template
### YYYY-MM-DD — Decision title
- Context:
- Decision:
- Alternatives:
- Evidence / official sources:
- Consequences:
- Follow-up:

## Build log template
### YYYY-MM-DD — Milestone / task
- Commit:
- Implemented:
- Tests and commands:
- Chain/network evidence:
- Known limitations:
- Next task:
