# Integration Verification Matrix

Statuses: `UNKNOWN`, `DOCS_VERIFIED`, `TESTNET_VERIFIED`, `BLOCKED`, `NOT_IN_SCOPE`. Documentation alone never qualifies as testnet verification.

| Integration question | Evidence required | Initial status |
|---|---|---|
| ENSv2 Sepolia deployment and subname registration | Official ENS docs/deployment reference and successful registration transaction | UNKNOWN |
| Resolver and live record read/write | On-chain update and successful runtime resolution | UNKNOWN |
| Agent metadata record conventions | Current official ENSIP/specification and parser tests | UNKNOWN |
| ENS delegated permissions, if used | Official docs and allowed/denied write tests | UNKNOWN |
| x402 facilitator supports Hedera network | Live `/supported` response and exact network identifier | UNKNOWN |
| x402 supports selected asset/scheme | Official docs plus successful paid test request | UNKNOWN |
| x402 receipt verification/failure semantics | Successful, rejected, expired and replay tests | UNKNOWN |
| Agent HBAR accounts and signing | Testnet account evidence and safe signing test | UNKNOWN |
| HBAR subcontract transfer | HashScan transaction and Mirror Node confirmation | UNKNOWN |
| HCS publish and read | Topic ID, transaction/sequence evidence and readback | UNKNOWN |
| Inference metering | Provider usage/charge evidence and documented billing rail | UNKNOWN |
| External customer eligibility | Counterparty evidence and official track rules | UNKNOWN |
| Currency-safe profitability | Accounting policy and unit tests | UNKNOWN |
| Smartest DeFi protocol/action | Official eligibility and executed testnet evidence | NOT_IN_SCOPE |
| Bloxchain supported network | Official supported-network list and deployment docs | NOT_IN_SCOPE |

## Verification procedure
For each row record source URL, access date, SDK version, network, exact conclusion and test output. If unsupported, mark `BLOCKED`; do not silently substitute a different chain or asset.
