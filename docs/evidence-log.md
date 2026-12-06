# Evidence Log

Only enter independently verified evidence. Never add secrets or fabricated values.

| UTC time | Event | Network | Agent/account | Amount/asset | Transaction ID | HashScan URL | HCS topic/sequence | External counterparty? | Status |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-03 19:27:20 UTC (consensus `1796326040.530084104`) | M2 test HBAR transfer, Research → Data. **Test only, not revenue or subcontract cost.** | Hedera testnet | `0.0.11717855` → `0.0.11717857` | 10000000 tinybars (0.1 HBAR); fee 198763 tinybars | `0.0.11717855@1796326031.719044118` | [HashScan](https://hashscan.io/testnet/transaction/1796326040.530084104) | — | No (builder-controlled accounts) | Confirmed: Mirror Node `CRYPTOTRANSFER` / `SUCCESS`, Data Agent credited exactly 10000000 |
| 2026-12-03 19:27:26 UTC (consensus `1796326046.769913697`) | M2 test HCS audit event `TEST_TRANSFER` (`test: true`) | Hedera testnet | Research Agent `0.0.11717855` (submit key) | — | `0.0.11717855@1796326040.590846344` | [Topic](https://hashscan.io/testnet/topic/0.0.11717861) | `0.0.11717861` / seq 1 | No | Confirmed: Mirror Node message bytes match what was sent |
| 2026-12-03 19:40:47 UTC (consensus `1796326847.907467938`) | Crash-safe payment check: test HBAR transfer with pre-journalled transaction ID. **Test only, not revenue or subcontract cost.** | Hedera testnet | `0.0.11717855` → `0.0.11717857` | 10000000 tinybars (0.1 HBAR); fee 198763 tinybars | `0.0.11717855@1796326840.374631472` | [HashScan](https://hashscan.io/testnet/transaction/1796326847.907467938) | — | No (builder-controlled accounts) | Confirmed: Mirror Node `SUCCESS`, valid start and 120 s duration match the journal entry |
| 2026-12-03 19:40:53 UTC (consensus `1796326853.792123890`) | HCS test audit event `TEST_TRANSFER` (`test: true`) for the transfer above | Hedera testnet | Research Agent `0.0.11717855` (submit key) | — | `0.0.11717855@1796326847.682940277` | [Topic](https://hashscan.io/testnet/topic/0.0.11717861) | `0.0.11717861` / seq 2 | No | Confirmed: Mirror Node message bytes match what was sent |
| 2026-12-04 08:41:43 UTC (consensus `1796373703.413292749`) | M3 x402 payment, first run: builder test payer → Research Agent via x402.org facilitator. **Test only, builder self-payment, not revenue.** | Hedera testnet | `0.0.10522353` → `0.0.11717855`; fee payer `0.0.9185802` (facilitator) | 1000000 tinybars (0.01 HBAR), asset `0.0.0`; fee 403982 tinybars paid by facilitator | `0.0.9185802@1796373695.060755467` | [HashScan](https://hashscan.io/testnet/transaction/1796373703.413292749) | — | No (builder-controlled payer) | Confirmed: Mirror Node `CRYPTOTRANSFER` / `SUCCESS`; payer −1000000, Research Agent +1000000 exactly |
| 2026-12-04 08:41:47 UTC (consensus `1796373707.673270104`) | HCS test audit event `TEST_TRANSFER` (`test: true`) for the x402 payment above | Hedera testnet | Research Agent `0.0.11717855` (submit key) | — | `0.0.11717855@1796373702.772637341` | [Topic](https://hashscan.io/testnet/topic/0.0.11717861) | `0.0.11717861` / seq 3 | No | Confirmed: Mirror Node message bytes match what was sent |
| 2026-12-04 08:45:07 UTC (consensus `1796373907.619126817`) | M3 x402 payment, re-run on the committed code. **Test only, builder self-payment, not revenue.** | Hedera testnet | `0.0.10522353` → `0.0.11717855`; fee payer `0.0.9185802` | 1000000 tinybars (0.01 HBAR), asset `0.0.0`; fee 403982 tinybars paid by facilitator | `0.0.9185802@1796373899.496160717` | [HashScan](https://hashscan.io/testnet/transaction/1796373907.619126817) | — | No (builder-controlled payer) | Confirmed: Mirror Node `SUCCESS`; payer −1000000, Research Agent +1000000 exactly |
| 2026-12-04 08:45:14 UTC (consensus `1796373914.349510104`) | HCS test audit event `TEST_TRANSFER` (`test: true`) for the re-run | Hedera testnet | Research Agent `0.0.11717855` (submit key) | — | `0.0.11717855@1796373909.006120313` | [Topic](https://hashscan.io/testnet/topic/0.0.11717861) | `0.0.11717861` / seq 4 | No | Confirmed: Mirror Node message bytes match what was sent |
| 2026-12-06 03:54 UTC (consensus `1796528877.483903075`) | Completed local paid brief; buyer account paid Research. **External revenue, based on the user's confirmation that the buyer is an independent customer.** | Hedera testnet | Buyer `0.0.10463298` → Research `0.0.11717855`; fee payer `0.0.9185802` | 200000000 tinybars (2 HBAR), native HBAR (`0.0.0`) | `0.0.9185802@1796528871.202085759` | [HashScan](https://hashscan.io/testnet/transaction/1796528877.483903075) | `0.0.11717861` / seq 5 | Yes (user-confirmed independent customer; account control not established by transaction evidence) | Mirror Node `SUCCESS`; exact transfer independently reconciled; HCS event has immutable `test: false` |
| 2026-12-06 03:54 UTC (consensus `1796528884.849900013`) | Research paid Data Agent for the brief's market data. **External-job subcontract cost.** | Hedera testnet | Research `0.0.11717855` → Data `0.0.11717857` | 20000000 tinybars (0.2 HBAR), native HBAR (`0.0.0`) | `0.0.9185802@1796528877.620253848` | [HashScan](https://hashscan.io/testnet/transaction/1796528884.849900013) | `0.0.11717861` / seq 6 | Not applicable (agent-to-agent) | Mirror Node `SUCCESS`; exact transfer independently reconciled |
| 2026-12-06 03:54 UTC | Gemini inference usage for job `3fbe3451-61a0-43a4-9c38-cee830230286` | Off-chain provider / Hedera testnet audit | Google Gemini `gemini-3.5-flash-lite` | 530 input / 279 output tokens; 0 micro-USD (free tier; no provider charge) | Provider response ID `-9oUa7eRGb7Qg8UP0fCVkQ0` | — | `0.0.11717861` / seq 7 | Not applicable | Provider-reported usage; zero cost on free tier, not an HBAR payment |

## ENS evidence
### Parent name
| Field | Value |
|---|---|
| Name | `onlyagents.eth` |
| Network | Sepolia (ENSv2) |
| Owner (ERC-1155 holder in ETHRegistry) | `0x9cC4bc554C544856E9DE2D244F05c0d6E8Be099A` (builder-controlled wallet) |
| Registered via | ENS Sepolia app (referrer "ENS Labs App"), through an app-created smart account `0x0c7a482c83ce2678f4b6cec667522e079dc24577` owned by the wallet |
| Commit transaction | [`0xf195c7aab7798981c5d611438ca87d63a93e37e708c19e107ebdc38c7bfa9457`](https://sepolia.etherscan.io/tx/0xf195c7aab7798981c5d611438ca87d63a93e37e708c19e107ebdc38c7bfa9457) (block 12264776, 2026-12-03 19:00:48 UTC) |
| Register transaction | [`0xe98467cb7b33ec1246fd6486ebc30318a918534e27c7e5fba54a81b4b07c9c1c`](https://sepolia.etherscan.io/tx/0xe98467cb7b33ec1246fd6486ebc30318a918534e27c7e5fba54a81b4b07c9c1c) (block 12264782, 2026-12-03 19:02:12 UTC) |
| Duration / expiry | 365.25 days / 2027-12-04 01:02:12 UTC |
| Paid | 8005501 MockUSDC base units (6 decimals; Sepolia test token, no real value) |
| Resolver | `0x8F04564f3b0E4053c7685907eDfe9132c4C05526` (per-name proxy of PermissionedResolverImpl `0x115eb53f…2b2c`) |
| Records set at registration | ETH address (coin type 60) = owner wallet; primary (reverse) name of the wallet = `onlyagents.eth` |
| Live resolution check | 2026-12-04, viem via Universal Resolver on Sepolia: resolver, ETH address and reverse name all as above |

Verified independently from transaction receipts and live resolution, not from the app UI.

### Agent subnames
| ENS subname | Network | Resolver | Records verified | Update transaction | Runtime resolution test |
|---|---|---|---|---|---|
| `research.onlyagents.eth` | Sepolia (ENSv2) | Parent's Permissioned Resolver `0x8F04564f3b0E4053c7685907eDfe9132c4C05526` (wildcard, no per-subname registration) | `class`, `agent-context`, `eth.onlyagents.capabilities` = `research-brief`, `eth.onlyagents.hedera-account` = `hedera:testnet:0.0.11717855`, `eth.onlyagents.payment` (x402 / exact / hedera:testnet / asset `0.0.0`); temporary `agent-endpoint[web]` points at the local Quick Tunnel `/research` path | Initial records [`0x4aa5579f…f705e9`](https://sepolia.etherscan.io/tx/0x4aa5579fff2fba854e64bdf6c0928345cb3915c3847603b0d2d531c4d8f705e9); temporary endpoint added in [`0x38af1fee…b2079c`](https://sepolia.etherscan.io/tx/0x38af1feeadee14f673f6e7278354dcee76ed7bcb29ca48744bbf2e5e4eb2079c) | Pass (2026-12-06): Universal Resolver readback and public tunnel check |
| `data.onlyagents.eth` | Sepolia (ENSv2) | Same resolver | Same keys; capabilities `market-data`, hedera-account `hedera:testnet:0.0.11717857`; temporary endpoint points at the local Quick Tunnel `/data` path | Initial records same as above; temporary endpoint added in [`0x38af1fee…b2079c`](https://sepolia.etherscan.io/tx/0x38af1feeadee14f673f6e7278354dcee76ed7bcb29ca48744bbf2e5e4eb2079c) | Pass (2026-12-06): Universal Resolver readback and public tunnel check |

Record-writing permission (Sepolia, all `SUCCESS`):
| Step | Transaction | Detail |
|---|---|---|
| Owner grants `ROLE_SET_TEXT` to the manager key | [`0xa371de2d…05f957`](https://sepolia.etherscan.io/tx/0xa371de2d2349684bc7fbf4551963e0b986a99541b3854f74bdb701df5205f957) (block 12265106) | `grantRootRoles(16, 0x1633529D72873445D47E109a40100AE1a37aa378)` from owner `0x9cC4…099A`; `EACRolesChanged` shows new bitmap `0x10` (text records only) |
| Owner funds the manager key | [`0xb61a196d…faa683`](https://sepolia.etherscan.io/tx/0xb61a196d1d3703926580af368a2d818052e5147c3f6c7a97bfaaf53f4bfaa683) (block 12265109) | 0.02 Sepolia ETH |
| Manager writes 10 text records in one `multicall` | [`0x4aa5579f…f705e9`](https://sepolia.etherscan.io/tx/0x4aa5579fff2fba854e64bdf6c0928345cb3915c3847603b0d2d531c4d8f705e9) (block 12265114, 2026-12-03 20:18:36 UTC) | Gas used 2944494 |

## Demo evidence
- Temporary local test endpoint (user-approved): `https://cell-valve-medical-log.trycloudflare.com`; public only while the local process and Quick Tunnel remain running. Not a deployment.
- ENS endpoint update, Sepolia, 2026-12-06: transaction [`0x38af1feeadee14f673f6e7278354dcee76ed7bcb29ca48744bbf2e5e4eb2079c`](https://sepolia.etherscan.io/tx/0x38af1feeadee14f673f6e7278354dcee76ed7bcb29ca48744bbf2e5e4eb2079c), block 12279861, wrote two `agent-endpoint[web]` records. The script verified six records per name through the Universal Resolver; both endpoints returned healthy/unpaid-gated responses.
- Local ledger fix verified 2026-12-06: with `LEDGER_START_SECONDS=1796320000`, localhost `/ledger` returned 200 after the Mirror Node confirmed 6 Research-account fee transactions totaling 3199840 tinybars; revenue, subcontract costs and jobs were all zero. This is a local testnet accounting view, not revenue evidence.
- Completed local job verified 2026-12-06: job `3fbe3451-61a0-43a4-9c38-cee830230286` delivered after a 2 HBAR buyer payment and 0.2 HBAR Research-to-Data payment. Both transfers are Mirror Node `SUCCESS`; HCS sequences 5–7 record the business events. The user has clarified that the buyer account is controlled by an independent customer; the ledger classifies the verified 2 HBAR as external revenue on that basis (external revenue 200000000 tinybars; external data cost 20000000 tinybars; one external job; inference cost 0 micro-USD). Account control is not provable from the transfer itself. The API `/health`, `/agents`, and `/ledger` checks passed. See the table above for transaction evidence.
- M8 deployment artifact: 2026-12-04, Docker image `onlyagents:deploy-check` built successfully locally; temporary container health `/health` 200. Render deployment and HTTPS public URL not created.
- Live local HTTPS smoke check: 2026-12-04; temporary Cloudflare Quick Tunnel, stopped after verification; `/agents` 200, ENS live resolution matched, `/ledger` 503 with no evidence, `/data/snapshot` 400 before payment; not ENS-published or claimed as deployment.
- Live inference smoke check: real HBAR snapshot at `2026-12-04T17:27:50.544Z`; Google Gemini `gemini-3.5-flash-lite`, response ID `FvgSa7fqMOaD694Pya_QyA4`, finish `STOP`, 531 input / 255 output tokens, free tier 0 micro-USD off-chain. No HBAR inference payment, customer brief or paid revenue.
- Live demo URL:
- Research Agent ENS:
- Data Agent ENS:
- Hedera network:
- HCS topic:
- External customer payment:
- Data Agent HBAR subcontract payment:
- Inference usage/charge evidence and payment rail:
- Reconciled ledger:

## Hedera accounts and topic (testnet)
| Role | ID | Key | Notes |
|---|---|---|---|
| Operator (builder) | `0.0.10522353` | ECDSA | Created in Hedera portal. Funds agent accounts; admin key of audit topic. |
| Research Agent | [`0.0.11717855`](https://hashscan.io/testnet/account/0.0.11717855) | ECDSA (generated locally, stored only in `.env`) | Created 2026-12-03 with 50 HBAR from operator. Memo "OnlyAgents Research Agent (testnet)". |
| Data Agent | [`0.0.11717857`](https://hashscan.io/testnet/account/0.0.11717857) | ECDSA (generated locally, stored only in `.env`) | Created 2026-12-03 with 5 HBAR from operator. Memo "OnlyAgents Data Agent (testnet)". |
| HCS audit topic | [`0.0.11717861`](https://hashscan.io/testnet/topic/0.0.11717861) | admin: operator; submit: Research Agent | Memo "OnlyAgents audit log (testnet)". Only the Research Agent can publish. |

All three were checked with direct Mirror Node REST queries (`/accounts`, `/transactions`, `/topics`) after creation, separately from the script's own checks. HashScan transaction links use the consensus timestamp; confirm they open correctly before using them in the submission.

## x402 failure-path checks (M3, 2026-12-04, both runs)
Run by `pnpm m3 proof` against the live x402.org facilitator; no funds moved in any of these.
| Case | Result |
|---|---|
| Unpaid request | HTTP 402; challenge `exact` / `hedera:testnet` / asset `0.0.0` / 1000000 tinybars / payTo `0.0.11717855`, checked by the buyer against live ENS records of `research.onlyagents.eth` |
| Payment signed by a key that does not control the payer account | Refused: facilitator `/verify` returned `invalid_exact_hedera_payload_signature_invalid`; never settled |
| Correctly signed payment whose validity window started 10 min earlier | Refused by the gate as `expired` before the facilitator was called |
| Same paid header sent again after success | Refused as `replayed`; facilitator not called again |
