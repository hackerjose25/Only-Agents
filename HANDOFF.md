# HANDOFF.md — Instructions for the next coding agent (Codex)

Handed off on 2026-12-04. Development moves to a teammate's machine running Codex.

## 1. Read first (in this order)
1. `AGENTS.md`: these rules are mandatory and override everything else. They include: fail closed, no fake transactions or revenue, testnet only, integer base units, no secrets in git, logs or prompts.
2. `README.md`: the product source of truth and current status.
3. `history.md`, newest entry first: every decision made so far and the reason for it.
4. `workstructure.md`: the milestones M0–M9 and the gate each must pass.
5. `docs/verification-matrix.md`, `docs/ens-records.md`, `docs/security.md`.

Do not change the product scope. Do not reopen decisions already recorded in `history.md` unless you find a factual error. If you do, record the correction as a new history entry.

## 2. Current state
| Milestone | State |
|---|---|
| M0 repo foundation | Done |
| M1 ENS subnames `research.` / `data.onlyagents.eth` on Sepolia | Done; live records, validated. Temporary `agent-endpoint[web]` records point to the active local Quick Tunnel for testing; they become stale when it stops. No permanent deployment |
| M2 Hedera testnet accounts and HCS topic | Done: Research `0.0.11717855`, Data `0.0.11717857`, topic `0.0.11717861` |
| M3 x402 payments in native HBAR (x402.org facilitator) | Done; Mirror Node evidence in `history.md` (builder self-payment, not revenue) |
| M4 Data Agent subcontracting | One local paid brief completed; 0.2 HBAR Research-to-Data transfer independently verified on Hedera testnet |
| M5 Research Agent / inference | One brief delivered after a 2 HBAR payment from a user-confirmed independent customer's account; Gemini free-tier usage 530 input / 279 output tokens, 0 micro-USD |
| M6 Ledger and HCS audit | Live job reconciled; ledger counts the buyer payment as external revenue based on user confirmation. HCS sequences 5–7 are recorded in `docs/evidence-log.md` |
| M7 Customer experience / hardening | Local paid happy path passed. Browser checkout still has live facilitator signature rejection after the single-node workaround; duplicate connector initialization is fixed and verifier detail is now preserved. Live HashPack settlement and refund/failure paths remain unverified |
| Inference provider | Switched from Anthropic to **Google Gemini** (`gemini-3.5-flash-lite`, `@google/genai` 3.6.1); see `apps/api/src/research/inference.ts` |
| M8 deploy, demo, submit | User elected to keep the project local; permanent deployment not started |
| M9 stretch (Smartest DeFi) | Only after M8. Bloxchain stays deferred |

## 3. Setup on the new machine
```sh
git clone https://github.com/hackerjose25/Only-Agents.git && cd Only-Agents
# Node.js 22, pnpm 9.15.0
pnpm install --frozen-lockfile
pnpm check            # format, build, lint, typecheck, tests: must pass before any change
```
**Secrets are not in git.** The builder must send the teammate the `.env` file over a private channel, never through a commit, an issue or chat logs. Copy it to the repo root. The variable names are listed in `.env.example`.
- Ask the builder for the local `.data/` folder too (payment journal, x402 receipts, jobs). It is local state, not proof, but it keeps journalled payments idempotent. If it is missing, start empty; never fabricate it.
- If a required variable is missing, the service refuses to start. That is by design. Do not weaken `requireEnv`.

## 4. Next tasks, in order (smallest slice each)
1. **External customer evidence:** the user confirms buyer `0.0.10463298` is an independent customer, and the payment is included as external revenue. Account control is not independently provable from the transfer record; preserve that qualification in reporting.
2. **M7 browser checkout:** diagnose the facilitator's preserved `invalidMessage` from a new attempt; the post-workaround attempt still failed signature verification before settlement. No live retry without fresh explicit user approval. ENS currently points to a temporary tunnel, which must be active and reachable.
3. **M7 live failure paths:** test ENS failure, facilitator outage, data-source failure, and inference failure/refund. Use safe non-settling probes where possible; do not make a paid case without approval.
4. **Paid inference evidence:** only if the provider account is configured for paid billing and the user explicitly approves the cost; current live brief used Gemini free tier and cost 0 USD.
5. **Deployment (M8):** intentionally deferred by the user. Do not deploy or publish a permanent URL unless asked. Current ENS endpoint URLs are temporary and become stale when the tunnel stops.
6. **M8 submission:** only if requested later, check current official ETHGlobal requirements, finalize demo evidence/video, and assess network-specific eligibility.

## 5. Working protocol (from AGENTS.md)
For every task: read the docs, state the milestone and acceptance criteria, verify the **current official docs** for the integration you are touching, implement the smallest complete slice, run `pnpm check`, then update `history.md`, the verification matrix and the README status. Report the changed files, the commands you ran and their results, the evidence, the limitations, and the next task.
- Never invent SDK APIs, contract addresses, ENS keys or explorer URLs.
- If a credential, test funds or an external service is missing, **report the blocker**. Do not mock success.
- Commits: describe honestly what was built and what was verified live versus only tested.
