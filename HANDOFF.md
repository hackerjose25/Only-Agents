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
| M1 ENS subnames `research.` / `data.onlyagents.eth` on Sepolia | Done; live records, validated. `agent-endpoint[web]` **not yet set** (needs a deployment) |
| M2 Hedera testnet accounts and HCS topic | Done: Research `0.0.11717855`, Data `0.0.11717857`, topic `0.0.11717861` |
| M3 x402 payments in native HBAR (x402.org facilitator) | Done; Mirror Node evidence in `history.md` (builder self-payment, not revenue) |
| M4–M7 Data Agent, Research Agent, refunds, HCS ledger, web page, `pnpm buy` CLI | **Code written and tested (107 tests), never run live** |
| Inference provider | Switched from Anthropic to **Google Gemini** (`gemini-3.5-flash-lite`, `@google/genai` 3.6.1); see `apps/api/src/research/inference.ts` |
| M8 deploy, demo, submit | Not started |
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
1. **Gemini key:** `LLM_API_KEY` (from aistudio.google.com) and `LLM_BILLING_TIER=free|paid` in `.env`. On `free` the recorded cost is $0, because the free tier bills nothing. Never record a list-price estimate as a paid cost.
2. **First live brief, locally:** run `pnpm start` (it needs an `https://` `PUBLIC_BASE_URL`; a tunnel is acceptable for testing). Check the Gemini response handling against the real API (`usageMetadata`, `finishReason`, `responseId`). Fix only what is actually wrong.
3. **Deploy (M8):** `Dockerfile` / `render.yaml` are ready but the Docker build is untested. Render persistent disks need a paid instance; choose a host and record that decision in `history.md`. Set `PUBLIC_BASE_URL`, then run `pnpm ens write-records` to publish `agent-endpoint[web]`, and verify it with a live ENS readback.
4. **M4 gate:** one builder test job → a real Research→Data HBAR payment, confirmed on the Mirror Node. Log the transaction IDs in `history.md`. It is labelled `test` because a builder account paid.
5. **M5/M6 gates:** recruit real **external** testnet customers (`pnpm buy HBAR` with their own accounts). Builder self-payments must never count as external revenue. Confirm that `/ledger` reconciles with HashScan and the HCS sequence numbers.
6. **M7:** walk through the failure paths on the deployment: ENS failure, facilitator down, data source down, inference failure leading to a refund.
7. **M8:** finish the README (setup, architecture, economics, evidence links), record the demo video, and check the ETHGlobal track requirements and deadline (`hackathon.md`).

## 5. Working protocol (from AGENTS.md)
For every task: read the docs, state the milestone and acceptance criteria, verify the **current official docs** for the integration you are touching, implement the smallest complete slice, run `pnpm check`, then update `history.md`, the verification matrix and the README status. Report the changed files, the commands you ran and their results, the evidence, the limitations, and the next task.
- Never invent SDK APIs, contract addresses, ENS keys or explorer URLs.
- If a credential, test funds or an external service is missing, **report the blocker**. Do not mock success.
- Commits: describe honestly what was built and what was verified live versus only tested.
