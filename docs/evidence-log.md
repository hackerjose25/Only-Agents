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
| `research.onlyagents.eth` | Sepolia (ENSv2) | Parent's Permissioned Resolver `0x8F04564f3b0E4053c7685907eDfe9132c4C05526` (wildcard, no per-subname registration) | `class`, `agent-context`, `eth.onlyagents.capabilities` = `research-brief`, `eth.onlyagents.hedera-account` = `hedera:testnet:0.0.11717855`, `eth.onlyagents.payment` (x402 / exact / hedera:testnet / asset `0.0.0`; native HBAR settlement proven in M3). `agent-endpoint[web]` not set: no deployed API yet | [`0x4aa5579f…f705e9`](https://sepolia.etherscan.io/tx/0x4aa5579fff2fba854e64bdf6c0928345cb3915c3847603b0d2d531c4d8f705e9) (block 12265114, 2026-12-03 20:18:36 UTC) | Pass (2026-12-04): `pnpm ens resolve research` via Universal Resolver, records validated |
| `data.onlyagents.eth` | Sepolia (ENSv2) | Same resolver | Same keys; capabilities `market-data`, hedera-account `hedera:testnet:0.0.11717857`; endpoint not set | Same transaction | Pass (2026-12-04): `pnpm ens resolve data` |

Record-writing permission (Sepolia, all `SUCCESS`):
| Step | Transaction | Detail |
|---|---|---|
| Owner grants `ROLE_SET_TEXT` to the manager key | [`0xa371de2d…05f957`](https://sepolia.etherscan.io/tx/0xa371de2d2349684bc7fbf4551963e0b986a99541b3854f74bdb701df5205f957) (block 12265106) | `grantRootRoles(16, 0x1633529D72873445D47E109a40100AE1a37aa378)` from owner `0x9cC4…099A`; `EACRolesChanged` shows new bitmap `0x10` (text records only) |
| Owner funds the manager key | [`0xb61a196d…faa683`](https://sepolia.etherscan.io/tx/0xb61a196d1d3703926580af368a2d818052e5147c3f6c7a97bfaaf53f4bfaa683) (block 12265109) | 0.02 Sepolia ETH |
| Manager writes 10 text records in one `multicall` | [`0x4aa5579f…f705e9`](https://sepolia.etherscan.io/tx/0x4aa5579fff2fba854e64bdf6c0928345cb3915c3847603b0d2d531c4d8f705e9) (block 12265114, 2026-12-03 20:18:36 UTC) | Gas used 2944494 |

## Demo evidence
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

