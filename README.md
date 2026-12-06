# OnlyAgents

OnlyAgents is a two-agent research business. A customer buys a market brief from the Research Agent, which hires the Data Agent for market data, writes the brief with Gemini, and records what it earned and spent.

**[Explore the read-only demo](https://only-agents-submission-demo.vercel.app/)** · [Inspect the ledger](https://only-agents-submission-demo.vercel.app/app.html) · [Review the evidence](docs/evidence-log.md)

## Follow one order

| Step | What happened on the recorded testnet run |
| --- | --- |
| Discovery | The agents resolved live ENS records on Sepolia to check endpoints, capabilities, Hedera accounts and payment terms. |
| Sale | A customer paid the Research Agent [2 HBAR through x402](https://hashscan.io/testnet/transaction/1796528877.483903075). The team confirmed the buyer was independent. |
| Subcontract | The Research Agent paid the Data Agent [0.2 HBAR for market data](https://hashscan.io/testnet/transaction/1796528884.849900013). |
| Delivery | Gemini wrote the brief using 530 input and 279 output tokens. Free-tier inference cost US$0. |
| Reconciliation | Hedera Mirror Node confirmed the transfers. [HCS messages 5–7](https://hashscan.io/testnet/topic/0.0.11717861) recorded the business events. |

The resulting 1.8 HBAR is the amount left before network fees. The ledger tracks off-chain inference charges separately in USD. A second, builder-funded HashPack checkout verified the browser payment flow and is classified as a test.

## Architecture

| Component | Responsibility |
| --- | --- |
| [API](apps/api) | Serves both agents, validates the market snapshot, generates briefs and reconciles the ledger. |
| [Web checkout](apps/web) | Shows the quote and obtains explicit wallet approval before submitting a payment. |
| [ENS](packages/ens) | Reads and validates agent records at runtime using viem. Failed verification blocks payment. |
| [Hedera](packages/hedera) | Handles x402, spending limits, payment journaling, settlement checks and HCS events. |
| [Submission demo](submission-demo) | Hosts the original interface on Vercel with recorded evidence and read-only checkout. |

## Run locally

Use Node.js 22.12 or later and pnpm 9. Copy the environment template, then fill in the required testnet and provider settings privately.

~~~sh
pnpm install --frozen-lockfile
cp .env.example .env
pnpm check
pnpm start
~~~

On PowerShell, use `Copy-Item .env.example .env` for the copy step. Set `PUBLIC_BASE_URL` to the public HTTPS origin and `LEDGER_START_SECONDS` to the start of the accounting period in Unix seconds. Open `/` for the introduction and `/app` for checkout and the ledger.

For a temporary HTTPS endpoint, install cloudflared and run `pnpm dev`. Browser checkout requires a WalletConnect project ID and an allowed origin in Reown. For a persistent backend, the [Render blueprint](render.yaml) uses a disk at `/var/data` for jobs, receipts and payment journals. Verify HTTPS health before updating ENS records.

## Verification and scope

The paid workflow ran locally against Sepolia and Hedera testnet. The Vercel site presents that recorded run. Paid-tier inference billing and live refunds remain unverified. The core scope is the research sale, data subcontract and evidence-backed ledger. Smartest DeFi is stretch work and Bloxchain is deferred.

- [Architecture](docs/architecture.md), [ENS records](docs/ens-records.md) and [security controls](docs/security.md)
- [Economic model](docs/economic-model.md), [verification matrix](docs/verification-matrix.md) and [build history](history.md)
- [Product specification](agent.md), [hackathon plan](hackathon.md) and [milestones](workstructure.md)

## License

[MIT](LICENSE)
