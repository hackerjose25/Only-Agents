# OnlyAgents — Product and Agent Specification

## Product promise
An external customer can discover and verify the Research Agent through ENS, pay for a research brief using x402 on Hedera, receive the brief, and inspect evidence of the Research Agent's revenue and costs. The Research Agent independently discovers a Data Agent through ENS, purchases market/price data in HBAR, and pays for its own metered inference.

## Research Agent
Responsibilities:
- Publish and maintain its ENS subname records.
- Sell a clearly scoped research brief to external customers through the verified x402/Hedera payment path.
- Resolve and verify the Data Agent from ENS at runtime.
- Request only the data required for the paid brief.
- Validate Data Agent response schema, timestamp, source and quality metadata.
- Pay the Data Agent in HBAR according to an agreed quote and deterministic spend policy.
- Invoke the configured model provider and meter actual usage.
- Produce and deliver a brief with source attribution and limitations.
- Reconcile revenue, data costs, inference charges, and network fees.
- Publish business events to HCS and expose transaction/HashScan evidence.

## Data Agent
Responsibilities:
- Publish its ENS subname and live records: endpoint, capabilities, Hedera account ID, and payment preference.
- Offer a narrow, documented market/price data service.
- Return structured data with source, timestamp, units, and provenance.
- Quote the service price before paid work.
- Receive HBAR only according to the agreed terms and verified destination.
- Never fabricate market data or misrepresent stale data as current.

## ENS identity contract
The app must resolve both agents from ENS at runtime. The record schema must be defined from verified ENS standards and current deployment behavior, not invented. At minimum the product needs endpoint, capabilities, Hedera account identifier, and payment preference. Validate record format, name ownership/authorization where applicable, network labels, and account consistency. Missing, malformed, stale, or unresolved records block discovery/hiring.

## Core business loop
`CUSTOMER_DISCOVERS_RESEARCH_AGENT → ENS_VERIFY → CUSTOMER_QUOTES → X402_PAYMENT → PAYMENT_VERIFY → DATA_AGENT_ENS_DISCOVERY → DATA_QUOTE → DATA_REQUEST → DATA_VALIDATE → HBAR_SUBCONTRACT_PAYMENT → INFERENCE_METER → BRIEF_DELIVERY → LEDGER_RECONCILIATION → HCS_AUDIT_PUBLISH`

Use explicit states and idempotency keys. Never start costly work before the customer payment is verified or a separately approved credit policy exists. Define failure/refund behavior for each stage.

## Failure and refund policy
**Proposed default, to be confirmed by the product owner before M5.**

| Failure point | Customer paid? | Action |
|---|---|---|
| ENS, quote or x402 payment fails | No | Stop. Nothing to refund. |
| Customer payment cannot be verified | Unconfirmed | Do not start work. Show `pending`/`failed`; never treat it as revenue. |
| Data Agent discovery, quote or response validation fails | Yes | Retry once if safe; otherwise refund the customer in full. No Data Agent payment is made. |
| Data Agent paid but returns invalid/stale data | Yes | Refund the customer in full. Record the Data Agent payment as a real cost and the refund as a `reversed` revenue event. |
| Inference fails after data purchase | Yes | Retry within spend caps; otherwise refund the customer in full. Record any costs already incurred. |
| Brief delivered | Yes | No refund. Revenue `confirmed`. |
| HCS publication fails | Any | Does not trigger a refund. Mark audit `failed`/`pending` and retry. |

Refunds are real, verified transfers back to the paying account, recorded with their transaction evidence. Every refund is capped at the amount the customer paid for that request.

## Economic definitions
- Revenue: actual, verified payment received by Research Agent for a completed paid service.
- Data cost: actual, verified HBAR transfer to Data Agent.
- Inference cost: actual provider usage/charge, classified by the actual billing rail. If paid outside Hedera, say so.
- Network cost: attributable network fee where reliable data is available.
- Net result: calculate separately by currency and accounting period. Never mix currencies without a disclosed conversion basis.
- Builder-controlled self-payments are not qualifying external customer revenue.

## Trust and safety rules
- LLM output is untrusted. It cannot choose arbitrary payment destinations or override policy.
- Validate agent endpoint responses and customer inputs.
- Keep private keys outside the model context.
- ENS failure, account mismatch, unsupported payment scheme, unverified settlement, spend-limit violation, invalid data, or chain outage must stop the affected operation.
- HCS publication failure is visible as an audit-pending/failed state; it does not reverse or prove payment settlement.

## Non-goals for core MVP
Generic multi-agent marketplace, reputation/ranking system, broad swarm orchestration, Uniswap, standalone ARGUS, Bloxchain governance, and DeFi execution. Add stretch features only after the end-to-end profitable loop is proven.
