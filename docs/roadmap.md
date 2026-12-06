# Roadmap, Go-To-Market and Feedback Cycles

Status labels: **Done** (verified with evidence), **Next** (planned, not started), **Later** (depends on earlier results).

## Roadmap

| Phase | Goal | Items | Status |
|---|---|---|---|
| 0. Hackathon MVP | One verifiable paid loop | ENS identity and discovery; x402 checkout (CLI and browser wallet); Data Agent subcontract in HBAR; metered inference; refunds; reconciled ledger on HCS | **Done on testnet**; see [verification-matrix.md](verification-matrix.md) |
| 1. Public beta | Anyone can try it | Stable deployment (Render blueprint in repo) with a permanent ENS endpoint; smaller browser wallet bundle; live failure and refund tests; CI running `pnpm check` | Next |
| 2. Validation | Real outside customers | 10+ external testnet customers; feedback log; repeat-purchase tracking (see feedback cycles below) | Next |
| 3. More payment options | Lower friction | Accept USDC (HTS token) through x402 alongside HBAR; publish price and capability changes through ENS records | Later |
| 4. Open agent supply | More than one Data Agent | Research Agent chooses between several Data Agents found through ENS by price and freshness, all under the same spend caps | Later |
| 5. Mainnet | Real revenue | Mainnet deployment only after security review and explicit approval; paid inference tier with provider invoices as evidence | Later |

## Go-to-market
1. **Start where the customers already are.** Hedera traders and HashPack users already hold HBAR and a wallet, so checkout is two clicks. Post the live demo in Hedera and SaucerSwap community channels with a free testnet-HBAR walkthrough.
2. **Sell to machines, not only people.** Any x402 client can buy a brief without an account. List the Research Agent's ENS name and x402 endpoint in agent and x402 directories so bots can find it.
3. **Lead with trust.** The public ledger and HashScan links are the marketing: anyone can check that the agent earns more than it spends.
4. **Expand the catalogue cheaply.** New tokens and new data agents are added by configuration and ENS records, not new code.

## Market feedback cycles
| Cycle | Who | How | What we change |
|---|---|---|---|
| 1. Checkout usability | First 10 external testers | Watch them pay with HashPack on testnet; one short questionnaire after delivery | Wallet connection, wording, load time |
| 2. Brief quality | Paying customers | Rating plus a free-text field after each brief, stored with the job ID | Brief format, sources, tokens covered |
| 3. Price | Repeat customers and non-buyers | Ask the price they would pay; compare purchases at different list prices | Price per brief and Data Agent spend cap |
| 4. Agent buyers | Builders of x402 clients | Interviews with teams integrating the endpoint | API shape, capability records in ENS |

Results of each cycle are to be recorded in `docs/validation.md` with dates, counts and changes made. No validation results exist yet beyond the single customer recorded in [evidence-log.md](evidence-log.md).
