# Integration Verification Matrix

Statuses: `UNKNOWN`, `DOCS_VERIFIED`, `TESTNET_VERIFIED`, `BLOCKED`, `NOT_IN_SCOPE`. Documentation alone never qualifies as testnet verification.

| Integration question | Evidence required | Initial status |
|---|---|---|
| ENSv2 Sepolia deployment and subname registration | Official ENS docs/deployment reference and successful registration transaction | TESTNET_VERIFIED (2026-12-04): parent `onlyagents.eth`; `research.` and `data.` subnames resolve through the parent's resolver (wildcard), no per-subname registration needed |
| Resolver and live record read/write | On-chain update and successful runtime resolution | TESTNET_VERIFIED (2026-12-04): `setText` multicall by a manager key holding only `ROLE_SET_TEXT`; readback and validated discovery via Universal Resolver (see evidence log) |
| Agent HTTPS endpoint records | Live ENS readback and endpoint health check | TESTNET_VERIFIED (2026-12-06): Sepolia transaction `0x38af1feeadee14f673f6e7278354dcee76ed7bcb29ca48744bbf2e5e4eb2079c` added Research `/research` and Data `/data` URLs; Universal Resolver readback and public tunnel health passed. Temporary Quick Tunnel only; not a deployment |
| Browser-wallet x402 checkout | Official browser SDK entry, wallet connect/signing, explicit user confirmation, and independently verified testnet settlement | BLOCKED for live verification (2026-12-06): a post-workaround HashPack attempt was still rejected by facilitator signature verification before settlement. Local reproduction identified and fixed a multi-node transaction signature mismatch, but that was not the only failure. Duplicate `DAppConnector.init()` was also fixed; live HashPack signature verification remains unresolved and needs deeper diagnostics |
| Agent metadata record conventions | Current official ENSIP/specification and parser tests | DOCS_VERIFIED (2026-12-03) — ENSIP-26/27 drafts; schema proposed in `docs/ens-records.md`; Zod parser with fail-closed tests in `packages/ens` |
| ENS delegated permissions, if used | Official docs and allowed/denied write tests | UNKNOWN |
| x402 facilitator supports Hedera network | Live `/supported` response and exact network identifier | TESTNET_VERIFIED (2026-12-04): x402.org facilitator `/supported` lists `exact` / `hedera:testnet`, fee payer `0.0.9185802`; two settled payments (see evidence log) |
| x402 supports selected asset/scheme | Official docs plus successful paid test request | TESTNET_VERIFIED (2026-12-04): native HBAR (`0.0.0`), scheme `exact`, settled by x402.org facilitator; Blocky402 `/verify` also accepted a native-HBAR payload (not settled) |
| x402 receipt verification/failure semantics | Successful, rejected, expired and replay tests | TESTNET_VERIFIED (2026-12-04): success, wrong-key rejection (live facilitator), expired and replayed (gate) in `pnpm m3 proof`; 18 unit tests incl. facilitator outage, settle timeout and Mirror Node contradiction |
| Agent HBAR accounts and signing | Testnet account evidence and safe signing test | TESTNET_VERIFIED (2026-12-03): separate ECDSA accounts, key-to-account check against Mirror Node before signing |
| HBAR subcontract transfer | HashScan transaction and Mirror Node confirmation | TESTNET_VERIFIED (2026-12-06): completed local brief paid Data Agent `0.2 HBAR` (`20000000` tinybars); Mirror Node confirmed `SUCCESS`; subcontract cost for a user-confirmed independent customer's job |
| Payment idempotency / crash recovery | Unit tests for each journal state plus a live transfer with a pre-journalled transaction ID | TESTNET_VERIFIED (2026-12-04): `0.0.11717855@1796326840.374631472`; single-process journal only |
| HCS publish and read | Topic ID, transaction/sequence evidence and readback | TESTNET_VERIFIED (2026-12-03): topic `0.0.11717861`, seq 1 read back byte-for-byte |
| Ledger fee history window | Explicit bounded start timestamp and Mirror Node pagination | TESTNET_VERIFIED (2026-12-06): app requires `LEDGER_START_SECONDS`; testnet Mirror Node query from `1796320000` returned 9 transactions on one page. After the paid job, local `/ledger` returned 200 and reported 9 Research-account transactions / `5813777` tinybars in network fees; buyer account classification follows user confirmation of independent customer control |
| Inference metering | Provider usage/charge evidence and documented billing rail | TESTNET_VERIFIED (2026-12-06): completed local test job reported Gemini `gemini-3.5-flash-lite`, provider response ID `-9oUa7eRGb7Qg8UP0fCVkQ0`, 530 input / 279 output tokens, and 0 micro-USD on the free tier. A prior direct live smoke call also passed (see history); no paid-tier charge verified |
| Render deployment and persistent disk | Docker build, live health check, paid disk configuration | DOCKER_VERIFIED 2026-12-04: local image build passed and container `/health` returned 200 with a mounted temporary disk. PUBLIC_DEPLOYMENT UNKNOWN until Render credentials/service URL are available |
| External customer eligibility | Counterparty evidence and official track rules | UNKNOWN (2026-12-06): user confirms buyer `0.0.10463298` is independently controlled; the Hedera transfer proves settlement, not account ownership |
| Currency-safe profitability | Accounting policy, unit tests, and live ledger reconciliation | TESTNET_VERIFIED (2026-12-06): completed local job reconciles `200000000` tinybars buyer payment and `20000000` tinybars data payment to Mirror Node evidence; the ledger counts the buyer payment as external based on the user's counterparty confirmation, despite historical HCS seq 5 being immutable. USD inference cost remains separate at 0 micro-USD (free tier). Regression tests in `apps/api/src/ledger.test.ts` |
| Smartest DeFi protocol/action | Official eligibility and executed testnet evidence | NOT_IN_SCOPE |
| Bloxchain supported network | Official supported-network list and deployment docs | NOT_IN_SCOPE |

## Verification procedure
For each row record source URL, access date, SDK version, network, exact conclusion and test output. If unsupported, mark `BLOCKED`; do not silently substitute a different chain or asset.

## Verification notes

### 2026-12-06 — Browser-wallet checkout implementation (local only)
- Browser checkout uses `@hashgraph/hedera-wallet-connect` 2.1.3 and the `@hiero-ledger/sdk` 2.79.0 browser entry. The wallet bundle is loaded only when the customer starts wallet connection; signing rejects any transaction whose HBAR transfers or facilitator transaction ID differ from the approved quote.
- The app allows requests to the configured ENS endpoint origin so the local UI can quote through the active HTTPS tunnel. API responses allow the limited `GET`/`OPTIONS` CORS flow; the page CSP includes the configured endpoint, Mirror Node and WalletConnect service origins.
- Reown CSP reference: https://docs.reown.com/advanced/security/content-security-policy (accessed 2026-12-06). The documentation calls its policy partial and says to validate the actual wallet flows.
- Reown relay project-ID origins: https://docs.reown.com/appkit/vue/cloud/relay (accessed 2026-12-06). Localhost and 127.0.0.1 are permitted by default; non-local origins should be allowlisted, with scheme/port matching when specified.
- Browser reproduction showed the SDK requests `https://explorer-api.walletconnect.com/w3m/v1/getDesktopListings` and loads wallet icons from the same origin; the origin is allowed in both `connect-src` and `img-src`. Clicking connect now initializes the modal and reaches mobile QR and desktop wallet selection. This is connection-only validation: no wallet signature or payment was made.
- Local verification: browser bundle build, API build, TypeScript checks, checkout policy tests, and API route tests passed. No live wallet session, signed payment, or settlement was attempted. Actual use still requires a public project ID and approved app origin; any testnet payment requires separate explicit authorization.
- Follow-up quote fix (2026-12-06): expected `/research/brief` URL is derived from the validated live ENS endpoint, not the browser page origin, so localhost UI and tunnel-served API can agree on the x402 resource. Regression test added; this fix involves no payment.
- The latest browser receipt after the single-node signing change is still `FAILED`: payer `0.0.10463298`, transaction ID `0.0.9185802@1796541950.388105923`, reason `invalid_exact_hedera_payload_signature_invalid`. Hedera testnet Mirror Node returned `Not found`, and the API gate returns before settlement. The single-node fix addressed a real local-reproduced bug but did not solve the live rejection.
- The browser console also showed repeated WalletConnect initialization and a session request without listeners. `connectWallet()` called `DAppConnector.init()` both when connecting and before payment. Initialization is now guarded by a shared promise; failed initialization resets the connector.
- The gate now preserves the facilitator's bounded `invalidMessage` in the 402 response and failed receipt. This supports diagnosis without storing the payment payload, signature or headers. Current evidence points to application-side WalletConnect signing/lifecycle interoperability; it does not establish a HashPack defect. Live signature verification remains unresolved, and any further payment requires fresh explicit authorization.

### 2026-12-06 — Diagnose browser payer-signature rejection
- The latest browser receipts for payer accounts `0.0.10480270` and `0.0.10463298` are `FAILED` with `invalid_exact_hedera_payload_signature_invalid`. Their transaction IDs are absent from Hedera testnet Mirror Node. The gate returns on failed verification before `settlePayment`; no settlement or brief delivery occurred.
- The browser creates an unfrozen transaction and calls Hedera WalletConnect 2.1.3 `DAppSigner.signTransaction()`. That implementation freezes against the full testnet node set, signs the first node-specific body, then copies the returned signature map onto every body. The facilitator's Hedera SDK verifier checks each signature/body pair and rejects the mismatched node bodies.
- Reproduced locally without HashPack or any network payment using an ephemeral ECDSA key: seven node variants yielded one valid signature/body pair and `PublicKey.verifyTransaction()` rejected the transaction. Restricting the transaction to one node account before WalletConnect signing yielded one body and passed the same verifier.
- The app now selects one node account from the connected wallet's testnet network before signing. Targeted tests and a local cryptographic reproduction pass. This isolates the failure to the application/WalletConnect signing integration rather than establishing a HashPack defect. Live wallet retest remains unverified and requires fresh explicit user approval; no payment was sent during diagnosis.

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
