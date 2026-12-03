# Evidence Log

Only enter independently verified evidence. Never add secrets or fabricated values.

| UTC time | Event | Network | Agent/account | Amount/asset | Transaction ID | HashScan URL | HCS topic/sequence | External counterparty? | Status |
|---|---|---|---|---|---|---|---|---|---|
| — | No verified events yet | — | — | — | — | — | — | — | Initial template |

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
| Research Agent | Sepolia | — | — | — | Not tested |
| Data Agent | Sepolia | — | — | — | Not tested |

## Demo evidence
- Live demo URL:
- Research Agent ENS:
- Data Agent ENS:
- Hedera network:
- HCS topic:
- External customer payment:
- Data Agent HBAR subcontract payment:
- Inference usage/charge evidence and payment rail:
- Reconciled ledger:
