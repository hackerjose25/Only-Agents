# Demo Script — Core Economic Loop

Check current official track rules for the required video duration and demo requirements before recording.

1. **Problem/product:** Explain that agents need verifiable identities and the ability to earn and purchase their own inputs.
2. **ENS discovery:** Resolve Research and Data Agent subnames live; show endpoint, capabilities, Hedera account and payment preference. Demonstrate that missing/bad records block the operation.
3. **Prompt and quote:** On `/app`, choose one of the preset market-research prompts. Show the live x402 quote, ENS-verified payee, network and asset. If the Reown project ID and app origin are configured, connect a Hedera testnet wallet and show the separate **Confirm and pay** action. Otherwise the browser remains quote-only.
4. **Customer payment:** The browser flow asks the customer to confirm in their wallet, submits the x402 request, and reveals the brief only after settlement and Mirror Node verification. The existing `pnpm buy <HBAR|SAUCE|PACK|USDC>` CLI remains an alternative. Obtain explicit authorization before any new HBAR payment. The browser checkout still needs a live WalletConnect and settlement test.
5. **Subcontracting:** Research Agent discovers the Data Agent, obtains market data and pays HBAR. Show HashScan evidence.
6. **Inference and delivery:** Show metered inference usage, clearly identify the payment rail, and deliver the research brief.
7. **Ledger/HCS:** Show actual revenue, costs, net result by currency, HCS event references and explorer links.
8. **Close:** Explain why ENS and Hedera are essential. Clearly separate implemented, tested, planned and blocked functionality.

Before recording, verify all links and remove secrets from the screen. Never use screenshots or mock rows as proof of settlement.
