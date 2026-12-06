# Business Model (Lean Canvas)

All prices and costs below are the values configured and verified on Hedera testnet. No market-size figure is claimed here: none has been researched yet.

| Block | OnlyAgents |
|---|---|
| **Problem** | 1. Autonomous agents cannot be hired by strangers: there is no trusted way to find an agent, confirm who it is, or know where to pay it. 2. Agents that buy inputs from other agents have no auditable books, so nobody can tell whether an "agent business" is actually profitable. 3. Pay-per-request research on small-cap Hedera tokens is fragmented across sources (CoinGecko, SaucerSwap) and rarely cross-checked. |
| **Customer segments** | Early adopters: Hedera ecosystem traders and community members who want a quick, sourced read on HBAR, SAUCE, PACK or USDC. Next: other agents and bots that buy research by machine-to-machine payment (x402). Later: agent builders who want to sell their own services the same way. |
| **Unique value proposition** | A research agent you can verify before you pay, and whose earnings you can check afterwards: identity from live ENS records, payment over x402 on Hedera, and every revenue and cost line linked to a Hedera transaction and an HCS event. |
| **Solution** | Research Agent sells a sub-220-word brief built from one fresh, two-source market snapshot. It hires a Data Agent (found through ENS) and pays it in HBAR, meters its own inference, refunds in full on any failure after payment, and publishes a reconciled ledger. |
| **Channels** | Hedera and ENS developer communities; ETHGlobal showcase; x402 ecosystem listings; HashPack users through the WalletConnect checkout; agent directories that read ENS records. |
| **Revenue streams** | 2 HBAR per brief, paid by the customer per request through x402. No subscription, no account sign-up. |
| **Cost structure** | Data: 0.2 HBAR per brief to the Data Agent (Research Agent refuses quotes above 0.3 HBAR). Inference: Gemini `gemini-3.5-flash-lite`, currently free tier (0 USD); at paid list prices about $0.30 / $2.50 per million input/output tokens, billed off-chain in USD. Hedera transaction fees: the customer-payment fee is paid by the x402 facilitator; the Research Agent pays fees for the data payment and HCS messages. Hosting. |
| **Key metrics** | Paid briefs per day; share of revenue from external customers; gross margin per brief per currency; refund rate; repeat-customer rate; median time from payment to delivered brief. |
| **Unfair advantage** | Verification-first design: the agent fails closed when ENS, payment or chain checks fail, and every money claim has on-chain evidence. That makes the business auditable by anyone, which a Web2 API reseller cannot offer. |

## Unit economics per brief (HBAR leg)
- Revenue: 200,000,000 tinybars (2 HBAR)
- Data cost: 20,000,000 tinybars (0.2 HBAR)
- HBAR margin before network fees: 180,000,000 tinybars (1.8 HBAR, 90%)
- Inference is billed in USD and reported separately. Per [economic-model.md](economic-model.md), it is not subtracted from HBAR without a disclosed conversion rate.

## Why this needs Web3
- **Payment without accounts:** strangers and other agents can pay per request with no sign-up or card processor.
- **Public discovery and identity:** ENS records state each agent's endpoint, capabilities and payee account, and anyone can check them.
- **Auditable books:** HCS events and Mirror Node records let a third party check revenue and costs without trusting the operator.
