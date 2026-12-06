# OnlyAgents — Decision and Implementation History

Newest entries go first. This is an honest record; do not backdate work or rewrite history to imply features existed earlier.

## 2026-12-06 — Live browser checkout, Mirror Node query fix, submission docs
- After the exact-body signing fix, a HashPack browser payment settled: `0.0.9185802@1796548100.536577170`, 2 HBAR from builder test account `0.0.10522353`, Mirror Node `SUCCESS`; the 0.2 HBAR Data Agent payment was confirmed and the job was `DELIVERED`. Checkout test, not external revenue.
- The browser then failed its own Mirror Node check: `/api/v1/transactions/{id}?transactiontype=cryptotransfer` returns HTTP 400. Removed the unsupported filter in `apps/web/src/checkout.ts`.
- `scripts/dev.mjs`: on Windows, Node refuses to spawn `pnpm.cmd` without a shell (`spawn EINVAL`); added `shell` for win32 only.
- Added `docs/business-model.md` (Lean Canvas, unit economics) and `docs/roadmap.md` (roadmap, go-to-market, feedback cycles), and README "What's new" and "Network impact" sections. No market-size or traction figures were invented.

## 2026-12-06 — Fix root cause of browser payer-signature rejection
- Reproduced locally with no wallet or payment: for a single-node frozen transfer, WalletConnect 2.1.3 `DAppSigner.signTransaction()` sends the wallet a body re-encoded through `_makeTransactionBody()` and its protobuf writer (66 bytes), which omits default fields the SDK writes out in the frozen `bodyBytes` (90 bytes). The wallet signs the re-encoded bytes; the signature is attached to the SDK bytes, so the x402 verifier (and the network) can never accept it. This explains `invalid_exact_hedera_payload_signature_invalid` on every browser attempt.
- `apps/web/src/wallet.ts` no longer calls `signTransaction()`. New `signExactBodyWithWallet()` freezes for one node, sends the exact `bodyBytes` through `hedera_signTransaction`, and merges the returned signature map into that same body. Fails closed on multi-node transactions or an empty signature map.
- Tests: a test-only wallet with an ephemeral key signs what it receives and `PublicKey.verifyTransaction()` (the verifier's check) passes; a test pins the encoding mismatch. `pnpm check` passes (132 tests). Live HashPack settlement is still unverified; no payment was sent.

## 2026-12-06 — Fix duplicate WalletConnect initialization and expose verifier diagnostics
- The latest attempt after the single-node signing change still failed before settlement: receipt `0.0.9185802@1796541950.388105923` is `FAILED` with `invalid_exact_hedera_payload_signature_invalid`; testnet Mirror Node returned `Not found`.
- Browser console showed `WalletConnect Core is already initialized` and a relay session request without listeners. `connectWallet()` called `DAppConnector.init()` on initial connection and again before payment; changed it to share one initialization promise and reset on initialization failure.
- The x402 verifier response includes an `invalidMessage`, but the gate previously discarded it. It is now bounded and included in the 402 response and failed receipt; no transaction payload or signature is recorded. A regression test covers this diagnostic.
- The multi-node signature bug and single-node workaround are confirmed locally, but the latest live failure proves that was not the only issue. Current evidence does not establish a HashPack defect; live signature verification remains unresolved. No additional payment was sent.

## 2026-12-06 — Diagnose and work around browser payer-signature rejection
- The latest browser attempts from `0.0.10480270` and `0.0.10463298` were recorded as `FAILED` with `invalid_exact_hedera_payload_signature_invalid`; their IDs were absent from the Hedera testnet Mirror Node. The x402 gate records that verification failure and returns before calling settlement.
- Inspected the installed Hedera WalletConnect 2.1.3 `DAppSigner.signTransaction()` implementation and the x402 Hedera verifier. WalletConnect freezes the transaction against multiple node accounts, asks the wallet to sign the first node-specific body, and copies that signature map onto every body; the facilitator's SDK verifies each body/signature pair.
- Reproduced locally using an ephemeral ECDSA key and no wallet or network payment: a seven-node transaction had one valid signature/body pair and failed `PublicKey.verifyTransaction()`. Pinning the transaction to one valid node before signing produced one body and passed verification. This points to our application/WalletConnect signing integration, not evidence of a HashPack defect.
- The browser now selects one node account from the connected testnet wallet network before signing. Added a unit test for node selection and fail-closed behavior. Live HashPack signing/settlement is still unverified; no retry or HBAR spending was performed. A fresh explicit user approval is required before live testing.

## 2026-12-06 — Fix browser quote resource URL when UI uses localhost
- The customer UI may run on localhost while the ENS-verified Research endpoint is an HTTPS Quick Tunnel. The quote challenge correctly identifies its resource using the public service URL, so comparing it with the UI origin incorrectly rejected valid quotes.
- Browser policy now derives the expected `/research/brief` resource from the validated live ENS endpoint for both quote display and the pre-payment recheck. This preserves exact resource validation without coupling it to the UI origin.
- Added a regression test for the localhost/public-tunnel origin split. No wallet session, signature, or payment was made.

## 2026-12-06 — Allow WalletConnect wallet-list API in the app CSP
- Reproduced the connect-button issue in the browser. WalletConnect initialization was blocked because the app's `connect-src` CSP omitted `https://explorer-api.walletconnect.com`, which the SDK requests to list desktop wallet options.
- Added the observed origin to `connect-src` and `img-src`: the SDK also loads wallet icons from the same API. The route test asserts both directives, allowing wallet discovery assets to load.
- Reproduced the connection modal in the browser after the CSP correction. The modal displays mobile QR/connect options and desktop Hedera wallet providers. Connecting a wallet is still up to the user.
- No payment or wallet signature was made.

## 2026-12-06 — Implement browser-wallet checkout for preset research prompts
- Added a browser flow that obtains an unpaid x402 quote, rechecks live ENS payment records, connects a Hedera testnet wallet, requires a separate explicit confirmation, submits the x402 request, and reveals the brief only after settlement receipt and independent Mirror Node evidence agree.
- The wallet signer uses the SDK's browser-specific entry to avoid bundling Node gRPC/TLS modules. It validates the returned transfer contains only the quoted native-HBAR payer/payee amounts and the facilitator fee-payer transaction ID. Wallet code is deferred into a separate asset and loaded only when the customer starts wallet connection.
- Made the app accept only the configured Research endpoint origin so `/app` on localhost can use the live ENS endpoint on the active HTTPS tunnel. Added the corresponding constrained CORS and documented WalletConnect CSP service origins from Reown's official CSP guidance.
- Added `WALLETCONNECT_PROJECT_ID` as an optional public setting. Without it, the chat stays quote-only. Reown permits localhost/127.0.0.1 by default; other app origins must be allowlisted.
- Local verification passed: browser bundle build, API build, TypeScript checks, x402 checkout policy tests, exact wallet-transfer policy tests, and API route/CORS/CSP tests. No WalletConnect session, transaction signature, or HBAR payment was made. Live wallet checkout remains unverified and needs a configured public project ID plus separate explicit authorization for a testnet purchase.

## 2026-12-06 — Add preset research prompt chat with quote-only flow
- Added four predefined prompt buttons for HBAR, SAUCE, PACK, and USDC to `/app`; each maps only to the existing single-asset brief endpoint.
- Selecting a prompt requests the live unpaid x402 challenge and presents its quoted amount, payee, and network. The browser sends no payment signature, starts no research job, and never handles buyer credentials.
- The chat explains how to complete the paid flow using `pnpm buy <ASSET>` from the repository terminal; the CLI independently resolves ENS, enforces its configured spend ceiling, verifies settlement, and prints the delivered brief.
- Added route markup assertions and updated the README and demo walkthrough. No payment or additional chain transaction was made.

## 2026-12-06 — Add a separate OnlyAgents landing page and warm dark application theme
- Added a standalone introduction at `/` and moved the existing ENS discovery, unpaid x402 challenge, and ledger UI to `/app`; payment/API routes remain unchanged.
- Restyled both pages with a restrained warm-dark palette, editorial type scale, thin borders, responsive layouts, and reduced-motion support. The landing hero uses original CSS gradients and a softly animated orb rather than borrowing external media.
- Inspected the reference page; it currently exposes no `<video>` element. No third-party video, logo, or other brand asset was copied.
- Added route coverage and updated the README's local page locations.

## 2026-12-06 — Correct buyer classification after customer-control clarification
- The user clarified that buyer account `0.0.10463298` belongs to an independent customer, reversing the earlier statement that the account was theirs. The settlement facts are unchanged; this is a counterparty-control assertion, not something the Hedera transfer itself proves.
- Corrected the implementation so `BUYER_ACCOUNT_ID` is not automatically treated as builder-controlled. The Research operator and agent accounts remain explicitly classified as builder-controlled.
- The verified local job's 2 HBAR buyer payment is now classified as external revenue; the 0.2 HBAR Research-to-Data transfer is an external-job cost. The original HCS seq 5 event remains immutable and retains `test: false`.
- Documentation records the user's confirmation and the evidence limitation. No new transaction or HBAR spending was performed.

## 2026-12-06 — Local paid brief verified; builder activity excluded from revenue
- Authorization: the user approved one testnet brief purchase capped at 2 HBAR plus the Data Agent purchase and network fees, using their configured buyer account `0.0.10463298`. No further spending is authorized by this test.
- Completed job `3fbe3451-61a0-43a4-9c38-cee830230286` locally. The buyer paid 200000000 tinybars (2 HBAR) to Research; Research paid 20000000 tinybars (0.2 HBAR) to Data; Gemini `gemini-3.5-flash-lite` delivered the brief with 530 input / 279 output tokens and 0 micro-USD on the free tier. Both HBAR transfers independently returned `SUCCESS` on the Hedera Mirror Node; HCS sequences 5–7 record revenue, subcontract cost and inference usage.
- The buyer confirmed this is their own account, so this was builder-controlled test activity, not external customer revenue. The original HCS revenue event at sequence 5 is immutable and has `test: false`; it was not rewritten. Ledger code now uses the configured buyer account to classify this historic event as test activity.
- Verification after restarting the API with the updated code: `/health`, `/agents`, and `/ledger` returned successfully. The ledger reports external revenue `0`, test revenue `200000000` tinybars, test data cost `20000000` tinybars, one test job, 0 micro-USD inference cost, and `5813777` tinybars of Research-account network fees across 9 transactions. The job is now marked `test: true`.
- Remaining acceptance gap: no independent external customer, no confirmed paid-tier inference charge, and no refund/failure-path live verification. This test proves the local end-to-end paid happy path, not qualifying external revenue or profitability.
- Evidence and transaction links are recorded in `docs/evidence-log.md`; no additional HBAR spending was performed.

## 2026-12-06 — Temporary local endpoints published to ENS
- Authorization: user approved a temporary public HTTPS tunnel and Sepolia testnet ENS writes specifically for local testing; no Hedera HBAR spending was authorized.
- Verified official ENSv2 Permissioned Resolver docs: `ROLE_SET_TEXT` governs text-record setters; official Sepolia deployments page identifies the Universal Resolver. Existing local script checks resolver authorization, simulates gas, writes only changed records, waits for a successful receipt, and performs Universal Resolver readback.
- Started a Cloudflare Quick Tunnel to the local API and restarted the API with that HTTPS origin. `/health` and `/agents` returned 200; an unpaid Data Agent request returned 402 with the current tunnel URL in its challenge.
- Wrote Research `/research` and Data `/data` endpoint records on Sepolia: transaction `0x38af1feeadee14f673f6e7278354dcee76ed7bcb29ca48744bbf2e5e4eb2079c`, block 12279861. `pnpm ens resolve research|data` validated both endpoints, and `/agents` returned them from live ENS.
- No customer payment or data-subcontract payment was made. Both paid routes return 402 before payment.
- Limitation: this Cloudflare Quick Tunnel URL is public and temporary. It stops working if the tunnel or local API stops; it is not a permanent deployment. If the URL changes, update the ENS endpoint records while a new tunnel is active.

## 2026-12-06 — Fix ledger fee-history pagination failure
- Context: local `/ledger` returned 503 because an unset `LEDGER_START_SECONDS` silently defaulted to Unix timestamp 0; the Mirror Node query exceeded the client's 50-page safety bound.
- Decision: require an explicit accounting-period start instead of silently querying all account history. This follows the official Mirror Node transactions API pagination model (`links.next`) and preserves fail-closed behavior.
- Implemented: API startup now requires `LEDGER_START_SECONDS`; removed the `0` fallback; updated `.env.example` and README guidance.
- Live read-only evidence: querying the testnet Mirror Node from `1796320000` returned 9 Research-account transactions and no next page. This is a bounded local project accounting window, not a financial claim.
- Local verification: restarted the API with the accounting window; `/ledger` returned 200 and independently verified 6 Research-account network-fee transactions (3199840 tinybars), with zero revenue, data costs, or jobs.
- Still blocked: end-to-end paid job and HBAR subcontract payment have not been tested; customer/Research HBAR settlement requires separate approval.

## 2026-12-04 — Render M8 deployment artifact verified
- Official docs: Render Docker deployments and Blueprint persistent disks were checked; a paid instance is required for `/var/data` persistence.
- Implemented: selected Render testnet deployment in the handoff and retained the existing `Dockerfile`/`render.yaml` as the deployment artifact.
- Verified locally: `docker build -t onlyagents:deploy-check .` completed successfully; a container started with a runtime-only `.env`, mounted temporary `/var/data`, placeholder HTTPS `PUBLIC_BASE_URL`, and `/health` returned 200 `{"ok":true}`.
- Push-ready adjustment: excluded local `data/` in `.dockerignore` so prior journal/receipt state and `.env` are never shipped in the image. `render.yaml` remains the Blueprint entry point; secret values stay dashboard-only.
- Limitation: no Render account/API credentials or persistent disk service were created by this session. No service URL or ENS endpoint was published.

## 2026-12-04 — Live Gemini smoke check and local prior-state handoff
- Context: the local `.env` is present and `LLM_BILLING_TIER=free`; the existing tunnel launcher and temporary Cloudflare Quick Tunnel are available.
- Live check: fetched a real HBAR market snapshot, called `gemini-3.5-flash-lite` once through `@google/genai`, received `finish STOP`, provider response ID `FvgSa7fqMOaD694Pya_QyA4`, 531 input tokens and 255 output tokens, produced a 125-word brief, and recorded 0 micro-USD. No on-chain payment or customer brief was created.
- Evidence: temporary HTTPS startup `/agents` returned 200 and runtime ENS resolution matched the two live Sepolia subnames; `/ledger` 503 and `/data/snapshot` 400 remained truthful before payment/work.
- Local state: copied `x402-receipts.json` and `payments.json` supplied at private local paths into Git-ignored `data/`; linked `.data` to `data/` for compatibility with the existing default. These files are attempt state, not payment proof.
- Limitation: the Quick Tunnel was temporary and stopped after the check; it was not written to ENS or represented as a deployed endpoint.

## 2026-12-04 — Inference provider switched to Google Gemini
- Context: the builder has no Anthropic API key; Gemini API is available.
- Decision: model `gemini-3.5-flash-lite` (stable; cheapest Flash-Lite with verbatim pricing), `@google/genai` pinned 3.6.1 (3.7.0 was one day old). `ai.models.generateContent` with system instruction, `maxOutputTokens` 4000, thinking level LOW; anything but finish reason `STOP` fails the job and refunds the customer, with billed usage still recorded.
- Decision (honest cost): new required `LLM_BILLING_TIER`. The Gemini free tier bills $0, so `free` records cost 0 with a cost basis saying so; `paid` records provider-reported tokens (prompt + tool-use prompt as input; candidates + thoughts as output) at $0.30/$2.50 per MTok, rounded up to the micro-USD. Recording list price on the free tier would present an estimate as a paid cost. Note: on the free tier Google may use content to improve its products; briefs are built only from public market data.
- Sources: official pricing and models pages (ai.google.dev, now redirecting to aistudio.google.com), read 2026-12-04; SDK types read from the installed package.
- Removed `@anthropic-ai/sdk`. Tests: 107 total (3 new cost tests); `pnpm check` passes.
- Not verified live: no Gemini call made yet.
- Next task: builder adds `LLM_API_KEY` and `LLM_BILLING_TIER` to `.env`; one live brief locally, then deploy.

## 2026-12-04 — M4–M7 services: Data Agent, Research Agent, refunds, ledger, buyer CLI
- Context: the builder handed all product decisions to the coding agent after hackathon mentors did not answer the open questions; decisions below are made on that basis and can be revisited.
- Decision (market): Hedera ecosystem tokens HBAR, SAUCE, PACK, USDC — listed by both data sources, relevant to the Hedera track. Asset IDs checked against the live CoinGecko and SaucerSwap APIs.
- Decision (data sources): CoinGecko `/coins/markets` (keyless, ~5 calls/min, attribution required; optional demo key `DATA_SOURCE_API_KEY`; responses cached 60 s) and SaucerSwap `/tokens/{id}` (no key). Two independent sources so the brief can report their spread. Quotes older than 900 s are refused by the seller and again by the buyer.
- Decision (prices): brief 2 HBAR (`200000000`), data 0.2 HBAR (`20000000`); the Research Agent refuses data quotes above `30000000`. HBAR per job margin before inference and fees: 1.8 HBAR.
- Decision (model): Anthropic `claude-opus-5-5`, effort `low`, `@anthropic-ai/sdk` pinned 1.17.0. Price $4/$20 per MTok read from the official pricing page on 2026-12-04. Inference cost = provider-reported tokens × list price, stored in integer micro-USD and labelled off-chain; it is never converted to HBAR or presented as an HBAR payment. Server-side model fallbacks are deliberately **not** enabled: a silent switch to another model would make the recorded cost basis wrong; a refusal or error fails the job and refunds the customer.
- Decision (topology): both agents run in one service (`apps/api`, `/research` and `/data`) for the hackathon deployment. Each has its own Hedera account, ENS name and x402 gate; the Research Agent reaches the Data Agent only through the Data Agent's ENS endpoint and account records, never a local call. The deployed service holds only the Research Agent's key (it pays data, refunds and HCS submissions); the Data Agent only receives.
- Decision (refunds): any failure after the customer's payment is confirmed refunds the full price to the paying account, capped at the amount paid and allowed only to that account; verified on the Mirror Node. `REFUND_FAILED` is a visible state.
- Implemented: market sources and snapshot validation; paid `/data/snapshot` (the snapshot is fetched before payment is accepted, so an upstream outage never takes money); `ResearchService` job state machine PAID → DATA_PURCHASED → DELIVERED / REFUNDED / REFUND_FAILED with journalled, idempotent data purchases (`payX402`); HCS events CUSTOMER_REVENUE (delivered jobs only), DATA_SUBCONTRACT_COST, INFERENCE_USAGE (micro-USD, off-chain), CUSTOMER_REFUND, all labelled `test` when a builder account paid; `/ledger` rebuilt from HCS + Mirror Node with per-currency totals and external vs test separation; `/agents` live ENS view; web page; `pnpm buy` CLI (ENS discovery with endpoint required, price ceiling, journal, refund verification); `pnpm start`; `pnpm ens write-records` now publishes `agent-endpoint[web]` from `PUBLIC_BASE_URL`; `Dockerfile`, `.dockerignore`, `render.yaml`.
- Fixed: the daily spend cap did not count x402 payments made by an agent, because their transaction ID starts with the facilitator's account (`getOutgoingTinybarsSince`). A failed job could overwrite its saved data purchase with a stale copy; the failure path now reloads from the store. `payX402` threw away a seller's answer when the seller settled and then failed (so a buyer never saw its refund); it now returns the settled response for the caller to check.
- Tests: 104 total; `pnpm check` passes. Route tests cover unknown asset (400 before payment), data source outage (503, facilitator `settle` never called), ENS failure (502, no fallback).
- Not verified live: no model API key on this machine, no deployment, so no live job, live data purchase, inference charge or customer revenue exists yet. Docker image build not tested (Docker not installed here). Render persistent disks need a paid instance.
- Next task: builder provides `LLM_API_KEY` and a host; deploy, set `PUBLIC_BASE_URL`, run `pnpm ens write-records`, run one builder test job, then recruit external testnet customers.

## 2026-12-04 — M3 x402 payment proof (native HBAR, Hedera testnet)
- Verified before building: x402.org and Blocky402 `/supported` still list `exact` / `hedera:testnet`; a verify-only probe (no settle, no funds moved) got `isValid: true` from both for a native-HBAR (`0.0.0`) payload. Client, server-scheme and facilitator behaviour read from the installed `@x402/hedera` 2.33.0 source.
- Decision: facilitator x402.org (`X402_FACILITATOR_URL`, local `.env`); asset native HBAR. Blocky402 remains an alternative, not settlement-tested.
- Decision: `@hiero-ledger/sdk` pinned to exactly 2.90.1 (was ^2.91.0) because `@x402/hedera` pins it; two SDK copies made key types incompatible. Full test suite and `pnpm m2 check-operator` re-run on 2.90.1.
- Implemented: `packages/hedera/src/x402.ts` `X402Gate` (builds requirements from the facilitator's live `/supported`; decodes the buyer's transaction locally and refuses anything but one exact HBAR transfer payer → payTo; checks validity window; records the transaction ID before calling the facilitator; verify → settle → **independent Mirror Node check**; each payment unlocks once; a payment left pending after a settle error is re-checked on retry). `x402-client.ts` buyer side: refuses a 402 challenge whose payTo/asset/network differ from the seller's ENS records or whose price exceeds the per-request cap. `json-file.ts` shared atomic JSON store (journal refactored onto it). `apps/api` minimal `node:http` server with one paid route; `pnpm m3 supported|proof`.
- Chain evidence (testnet, builder self-payment, **not revenue**): `0.0.9185802@1796373695.060755467` and re-run on the committed code `0.0.9185802@1796373899.496160717`, each 1000000 tinybars to Research Agent `0.0.11717855`, fee paid by facilitator `0.0.9185802`; HCS `TEST_TRANSFER` seq 3 and 4. Wrong-key payment refused by the live facilitator; expired and replayed payments refused by the gate. Details in evidence log.
- Tests: 85 total (21 new); `pnpm check` passes.
- Limitations: the payer is the builder's operator account, so no external revenue yet (M5). Receipt store is a single-process JSON file (`.data/x402-receipts.json`). The paid route serves a test resource on localhost; it is not deployed and `agent-endpoint[web]` is still unset. The facilitator's fee-payer account is the facilitator's; its availability is an external dependency (gate answers 503 when it is down). Customer-side daily cap not applied (per-request cap only).
- Next task: M4 Data Agent subcontracting. Needs product decisions first: market covered, Data Agent's upstream source and price (README "Product definition").

## 2026-12-04 — M1 agent subnames and validated ENS discovery
- Implemented: `packages/ens` (viem 2.58.8). Record builder/parser per `docs/ens-records.md` (Zod-style fail-closed validation, capability allowlist, `hedera:testnet:` prefix, x402 payment JSON); live discovery through the Universal Resolver at viem's built-in address; `setText` multicall encoding with DNS wire-format names. `saveToEnvFile` moved to `packages/shared`. `pnpm check` now builds before lint so a fresh clone lints correctly.
- Verified on-chain before building: the parent resolver `0x8F04…5526` (ERC-1967 proxy of PermissionedResolverImpl) gave the owner and the app's smart account every role; `research.` and `data.onlyagents.eth` already resolved to it (wildcard). ABI checked against the verified implementation on Sourcify.
- Permission model: fresh manager key, granted only `ROLE_SET_TEXT` by the owner via a local page (owner signs in MetaMask; the main wallet key never enters `.env`).
- Chain evidence: grant `0xa371de2d…`, funding `0xb61a196d…`, records `0x4aa5579f…` (block 12265114). See evidence log.
- Issue found and fixed: the first readback hit a public RPC node behind the write block and reported a false mismatch; readback is now pinned to the receipt's block.
- Tests: 64 total (16 new).
- Limitations: `agent-endpoint[web]` not set until the agent APIs are deployed, so hiring fails closed for now; payment asset `0.0.0` provisional until M3; capability vocabulary provisional until the product definition is final; manager role is resolver-wide (could be narrowed per key with `grantSetterRoles`).
- Next task: M3 x402 payment proof on Hedera testnet.

## 2026-12-04 — Crash-safe HBAR payments (reconcile before retry)
- Context: a crash between submitting a transfer and confirming it could make a retry pay twice. A Discord reply from another participant (not an official ruling) raised the same point.
- Implemented: `payHbar` takes an idempotency key and a payment journal. It fixes the transaction ID (`TransactionId.generate`, valid duration 120 s) and journals it as PENDING **before** submitting, then confirms on the Mirror Node even if submission threw. On a retry with the same key: CONFIRMED returns the earlier result, FAILED stops, PENDING waits, and only EXPIRED (validity window + 60 s grace passed with nothing on the Mirror Node) allows a new attempt. Reusing a key for a different payment is refused.
- Why it is safe: a Hedera transaction ID can reach consensus at most once and only within its validity window, so "not on the Mirror Node after the window" means it never settled.
- Files: `packages/hedera/src/journal.ts` (atomic JSON-file journal, fails closed if corrupt), `settlement.ts`, `operations.ts`; journal at `.data/payments.json` (git-ignored; local state, not proof).
- Tests: 11 new (48 total); `pnpm check` passes.
- Chain evidence: `pnpm m2 proof` on testnet, transfer `0.0.11717855@1796326840.374631472` (Mirror Node: SUCCESS, `valid_duration_seconds` 120, valid start matches the journalled ID), HCS test event seq 2.
- Limitations: single-process journal (no locking); pending payments are not yet counted toward the daily cap; a precheck rejection waits out the full window (~3 min) before it counts as EXPIRED.
- Next task: M1 agent subnames.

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
