# Economic Model and Ledger Rules

## Event categories
- `CUSTOMER_REVENUE`: verified customer payment received by Research Agent.
- `DATA_SUBCONTRACT_COST`: verified HBAR transfer to Data Agent.
- `INFERENCE_USAGE`: actual provider usage/charge, with payment rail and evidence.
- `OTHER_INPUT_COST`: other real paid input, with evidence and payment rail.
- `NETWORK_FEE`: attributable Hedera fee where reliably available.
- `HCS_AUDIT_EVENT`: publication status and HCS transaction/sequence references; not itself revenue or cost.

## Net result
Calculate separately per asset/currency and accounting period:
- `net_HBAR = HBAR_revenue - HBAR_expenses`
- `net_USD = USD_revenue - USD_expenses`

Do not subtract a USD inference charge from HBAR revenue without an explicit conversion rate, source, timestamp and methodology. Show mixed-currency operating results as separate totals unless conversion is defensible and disclosed.

## Minimum ledger fields
`eventId`, `occurredAt`, `eventType`, `agentEnsName`, `counterpartyEnsName`, `counterpartyAccountId`, `amountBaseUnits`, `assetId`, `network`, `purpose`, `transactionId`, `hashscanUrl`, `hcsTopicId`, `hcsSequenceNumber`, `evidenceSource`, `paymentRail`, `status`.

## Status semantics
- `pending`: initiated, not confirmed.
- `confirmed`: independently verified settlement.
- `failed`: failed or rejected.
- `reversed`: reversed/refunded with evidence.
- `offchain_recorded`: actual off-chain provider charge/usage with provider evidence.
- HCS publication status is tracked separately from payment status.
