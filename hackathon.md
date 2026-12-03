# ETHGlobal Agentic Markets — Hackathon Plan

## Event and deadline
Use the official ETHGlobal dashboard for the authoritative event window, submission deadline, timezone, track wording, prize eligibility and required fields. Do not rely on stale copied dates or assume testnet activity qualifies where a track specifies mainnet.

## Product pitch
OnlyAgents is an autonomous research business with verifiable identity and economics. A customer pays a Research Agent for a brief; the Research Agent discovers a Data Agent through ENS, buys market/price data in HBAR, pays for model inference, delivers the brief, and publishes an evidence-backed revenue/cost ledger to HCS.

## Core track: ENS — Best Integration of AI Agents with ENSv2
The finalized project brief targets ENS as a core partner integration. The implementation must demonstrate that ENS materially enables agent identity and discoverability:
- Agent subnames registered on the required supported network and resolving successfully.
- Live records for endpoint, capabilities, Hedera account identifier and payment preference.
- Runtime discovery and verification; no hardcoded identity or endpoint fallback.
- Working live demo, not video-only.
- Use current ENSv2 deployment/docs and verify any ENSIP record conventions before coding.
- If using ENS Enhanced Access Control/delegation, prove allowed and rejected record updates.

## Core track: Hedera — Most Profitable Agent
The finalized project brief targets this as a core track. Demonstrate:
- Research Agent's own Hedera account.
- Actual customer payment received for a real service.
- Actual paid input/expense, especially HBAR subcontract payment to Data Agent.
- Actual inference usage and honest classification of its payment rail.
- Revenue/cost ledger reconciled to Hedera transaction evidence and HCS events.
- External customer/counterparty not controlled by builders where required by official rules.
- Public repository with setup, architecture and economic model.
- Demo video length and network requirements must be checked against current official rules before submission.

## Stretch: Hedera — Smartest DeFi Agent
Only consider after the core loop is end-to-end reliable. Verify eligible protocols, network, asset, action and judging requirements first. Do not add a cosmetic DeFi panel or pretend a simple transfer is DeFi.

## Deferred: ParticleCS Bloxchain
Do not implement in the core MVP. Before reconsidering:
- Check official supported networks and current deployment addresses.
- Verify latest contracts/SDK and a real governed-account use case.
- Do not claim governance over native Hedera transfers without official proof.
- Ensure the integration will not jeopardize the core submission.

## Evidence checklist
Maintain `docs/evidence-log.md` with:
- ENS subnames, resolver, records and registration/update transactions.
- Hedera network and agent account IDs.
- External customer payment transaction and HashScan link.
- Research-to-Data Agent HBAR payment transaction and HashScan link.
- HCS topic, message transaction IDs and sequence numbers.
- Inference usage/charge evidence and explicit billing rail.
- Reconciled ledger and live demo URL.
- Testnet/mainnet and builder/external counterparty labels.

Never fabricate evidence or use screenshots as a substitute for transaction IDs when links are available.

## Submission package
- Public GitHub repository with clear setup and architecture.
- Working ENS-powered live demo.
- End-to-end economic loop and evidence links.
- Concise explanation of the economic model and why ENS/Hedera are essential.
- Demo video meeting current official duration and content rules.
- Truthful distinction between implemented, tested, planned and blocked work.
