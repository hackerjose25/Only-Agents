# Integration Verification Matrix

Statuses: `UNKNOWN`, `DOCS_VERIFIED`, `TESTNET_VERIFIED`, `BLOCKED`, `NOT_IN_SCOPE`. Documentation alone never qualifies as testnet verification.

| Integration question | Evidence required | Initial status |
|---|---|---|
| ENSv2 Sepolia deployment and subname registration | Official ENS docs/deployment reference and successful registration transaction | TESTNET_VERIFIED (2026-12-04): parent `onlyagents.eth`; `research.` and `data.` subnames resolve through the parent's resolver (wildcard), no per-subname registration needed |
| Resolver and live record read/write | On-chain update and successful runtime resolution | TESTNET_VERIFIED (2026-12-04): `setText` multicall by a manager key holding only `ROLE_SET_TEXT`; readback and validated discovery via Universal Resolver (see evidence log) |
| Agent metadata record conventions | Current official ENSIP/specification and parser tests | DOCS_VERIFIED (2026-12-03) — ENSIP-26/27 drafts; schema proposed in `docs/ens-records.md`; Zod parser with fail-closed tests in `packages/ens` |
| ENS delegated permissions, if used | Official docs and allowed/denied write tests | UNKNOWN |
| x402 facilitator supports Hedera network | Live `/supported` response and exact network identifier | TESTNET_VERIFIED (2026-12-04): x402.org facilitator `/supported` lists `exact` / `hedera:testnet`, fee payer `0.0.9185802`; two settled payments (see evidence log) |
| x402 supports selected asset/scheme | Official docs plus successful paid test request | TESTNET_VERIFIED (2026-12-04): native HBAR (`0.0.0`), scheme `exact`, settled by x402.org facilitator; Blocky402 `/verify` also accepted a native-HBAR payload (not settled) |
| x402 receipt verification/failure semantics | Successful, rejected, expired and replay tests | TESTNET_VERIFIED (2026-12-04): success, wrong-key rejection (live facilitator), expired and replayed (gate) in `pnpm m3 proof`; 18 unit tests incl. facilitator outage, settle timeout and Mirror Node contradiction |
| Agent HBAR accounts and signing | Testnet account evidence and safe signing test | TESTNET_VERIFIED (2026-12-03): separate ECDSA accounts, key-to-account check against Mirror Node before signing |
| HBAR subcontract transfer | HashScan transaction and Mirror Node confirmation | TESTNET_VERIFIED for a test transfer under spend policy (2026-12-03); real paid data subcontract is M4 |
| Payment idempotency / crash recovery | Unit tests for each journal state plus a live transfer with a pre-journalled transaction ID | TESTNET_VERIFIED (2026-12-04): `0.0.11717855@1796326840.374631472`; single-process journal only |
| HCS publish and read | Topic ID, transaction/sequence evidence and readback | TESTNET_VERIFIED (2026-12-03): topic `0.0.11717861`, seq 1 read back byte-for-byte |
| Inference metering | Provider usage/charge evidence and documented billing rail | TESTNET_VERIFIED (2026-12-04): live free-tier Gemini call used a real HBAR snapshot, returned provider response ID `FvgSa7fqMOaD694Pya_QyA4`, model `gemini-3.5-flash-lite`, finish `STOP`, 531 input/255 output tokens, and 0 micro-USD. Official SDK usage fields and pricing checked; no paid invoice or customer revenue exists |
| Render deployment and persistent disk | Docker build, live health check, paid disk configuration | DOCKER_VERIFIED 2026-12-04: local image build passed and container `/health` returned 200 with a mounted temporary disk. PUBLIC_DEPLOYMENT UNKNOWN until Render credentials/service URL are available |
| External customer eligibility | Counterparty evidence and official track rules | UNKNOWN |
| Currency-safe profitability | Accounting policy and unit tests | DOCS_VERIFIED (2026-12-04): ledger keeps tinybars and micro-USD separate, never sums them, separates builder test jobs from external jobs, re-verifies every HBAR line on the Mirror Node; unit tests in `apps/api/src/ledger.test.ts`. No live jobs yet |
| Smartest DeFi protocol/action | Official eligibility and executed testnet evidence | NOT_IN_SCOPE |
| Bloxchain supported network | Official supported-network list and deployment docs | NOT_IN_SCOPE |

## Verification procedure
For each row record source URL, access date, SDK version, network, exact conclusion and test output. If unsupported, mark `BLOCKED`; do not silently substitute a different chain or asset.

## Verification notes

### 2026-12-03 — ENSv2 on Sepolia (docs only; no transaction yet)
Sources: https://docs.ens.domains/learn/deployments/ , https://docs.ens.domains/ensv2/overview/ , https://docs.ens.domains/ensv2/tutorial-app-developers/ , https://docs.ens.domains/ensv2/eth-registrar , https://docs.ens.domains/ensv2/subnames
- ENSv2 is deployed on Sepolia. The Sepolia Universal Resolver and ENS apps resolve through ENSv2. ENSv1 contracts still exist on Sepolia but are marked "no longer in use"; do not build on them.
- Mainnet still resolves through ENSv1 until the ENSv2 launch completes.
- Apps: https://sepolia.app.ens.domains and https://sepolia.explorer.ens.domains
- Registration on the ETH Registrar is paid in an ERC-20 token. On Sepolia the docs name MockUSDC, which anyone can mint for free. Flow: `isAvailable` → `getRegisterPrice` → `approve` → `commit` → wait at least 60 s → `register`. Names of 5+ characters list at $8/yr.
- Subnames: either keep records for all subnames in one Permissioned Resolver (no token per subname), or attach a UserRegistry and register each label (ERC-1155 per subname). Writing text records needs `ROLE_SET_TEXT` on the resolver; name ownership alone is not enough.
- Reading: viem `getEnsText` through the Universal Resolver; apps must not hardcode the Universal Resolver address. Writing: Permissioned Resolver `setText(bytes dnsName, string key, string value)`, or ENSjs ≥ 5.2.5 `@ensdomains/ensjs/wallet/v2`.
- Contract addresses: take them from the official Deployments page at build time, not from this note.
- Open: no ENS standard for AI-agent metadata found on these pages. The ENSIP list has not been checked yet, so "Agent metadata record conventions" stays UNKNOWN.

### 2026-12-03 — x402 facilitators with Hedera testnet (live `/supported` responses)
- `https://x402.org/facilitator/supported` (HTTP 200): lists `x402Version 2`, scheme `exact`, network `hedera:testnet`, fee payer `0.0.9185802`. No `hedera:mainnet`.
- `https://api.testnet.blocky402.com/supported` (HTTP 200): lists `x402Version 2`, scheme `exact`, network `hedera:testnet`, fee payer `0.0.7162784`, asset transfer methods `cryptoTransfer` and `transferExecutor`.
- Hedera docs (https://docs.hedera.com/solutions/ai/x402/facilitators, https://docs.hedera.com/solutions/ai/x402/exact-scheme) describe native HBAR as asset `0.0.0` with amounts in tinybars, and HTS fungible tokens as alternatives.
- Neither `/supported` response states which assets are accepted. A third-party example reports the x402.org facilitator may not accept native HBAR. Only a successful paid test on `hedera:testnet` settles this (M3).

### 2026-12-03 — ENS agent record standards (docs only)
Sources: https://docs.ens.domains/ensip/ , /ensip/5 , /ensip/9 , /ensip/25 , /ensip/26 , /ensip/27 , https://github.com/satoshilabs/slips/blob/master/slip-0044.md
- ENSIP-26 (Draft): `agent-context` and `agent-endpoint[<protocol>]` with documented protocols `mcp`, `a2a`, `web`; endpoint values must be valid URLs. A forum post says it was merged; the docs page still says draft.
- ENSIP-27 (Draft): reserved keys `class` (PascalCase, e.g. `Agent`) and `schema`.
- ENSIP-25 (Draft): `agent-registration[<ERC-7930 registry>][<agentId>]` links a name to an ERC-8004 registry entry. Not used in core MVP.
- ENSIP-5 (Final): custom service keys must use reverse-dot notation of a namespace the service owns.
- ENSIP-9 (Final): defines no Hedera encoding. SLIP-44 lists Hedera HBAR as coin type 3030. Decision: store the Hedera account as a namespaced text record instead.
- No standard key exists for capabilities or payment preference; custom service keys proposed in `docs/ens-records.md`.

### 2026-12-04 — x402 on Hedera testnet, native HBAR (M3, live)
Packages: `@x402/core` 2.33.0, `@x402/hedera` 2.33.0 (npm, latest on 2026-12-04). `@x402/hedera` pins `@hiero-ledger/sdk` 2.90.1 exactly, so the workspace now pins the same version (was 2.91.0) to keep one SDK copy.
- Read from the installed package source, not assumed: the client builds a `TransferTransaction` (payer −amount, payTo +amount, asset `0.0.0` → HBAR transfer) whose transaction ID account is the facilitator's `feePayer`; the facilitator co-signs, pays the fee and submits. Settle returns that transaction ID.
- Verify-only probe (no settle, no funds moved): both `https://x402.org/facilitator` and `https://api.testnet.blocky402.com` returned `isValid: true` for a native-HBAR payload.
- Chosen facilitator: x402.org (`X402_FACILITATOR_URL`). Blocky402 is an untested-for-settlement alternative.
- Live results: see evidence log, M3 rows and failure-path table.
- The gate does not trust the facilitator's settle answer: it releases the resource only after the Mirror Node shows `SUCCESS` with payTo credited exactly the price, and records each transaction ID so it unlocks at most once.

