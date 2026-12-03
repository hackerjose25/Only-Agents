# Architecture — OnlyAgents

## System overview
OnlyAgents consists of a customer-facing Research Agent and a supplier Data Agent. ENS provides agent identity/discovery; Hedera provides economic settlement and HCS audit events. The web/API layer orchestrates and presents evidence but is not authoritative for identity or payment settlement.

## Logical components
- Web: agent discovery, verification, customer quote/checkout, brief delivery, ledger evidence.
- API/orchestrator: request lifecycle, x402 server/client integration, idempotency and policy enforcement.
- Research Agent: customer service, supplier discovery, subcontracting, inference metering and brief creation.
- Data Agent: market/price data endpoint, quote, response provenance and HBAR receipt.
- ENS package: resolver, record parser, subname management, delegated record permissions only when verified.
- Hedera package: account operations, signing boundary, x402 adapter, Mirror Node verification and HCS publishing.
- Economics package: usage metering, evidence-backed ledger, reconciliation and currency-safe profit calculation.

## Trust boundaries
- LLM output is untrusted and cannot sign transactions or choose arbitrary destinations.
- ENS records and agent endpoints are untrusted until parsed and verified.
- Payment headers/receipts require server-side verification using the supported settlement path.
- HCS events are audit records, not substitutes for underlying transfers.
- Local database entries are projections/caches, never proof of identity or payment.

## Core flow
1. Resolve Research Agent ENS name and validate records.
2. Resolve Data Agent ENS name and validate records.
3. Check endpoint health, capabilities, account consistency and network labels.
4. Customer requests a brief and receives a price/payment requirement.
5. Verify customer payment before costly work begins.
6. Research Agent requests a quote and data from Data Agent.
7. Validate response provenance, timestamp, units and schema.
8. Pay Data Agent in HBAR under deterministic spend limits.
9. Meter inference usage and classify actual provider cost/payment rail.
10. Generate and deliver the brief.
11. Reconcile all evidence and compute net result by currency.
12. Publish business events to HCS and expose transaction/sequence links.

## Consistency rules
- Use integer base units for money.
- Use stable event IDs and idempotency keys.
- Confirm settlement independently.
- Keep off-chain inference billing distinct from on-chain payments.
- Do not claim HCS publication until confirmed.
