# Security Controls

- Keep `.env`, private keys, seed phrases, API keys and credentials out of Git.
- Keep signing server-side and outside LLM context.
- Use separate Research and Data Agent accounts/keys.
- Apply per-request and daily spend caps, allowlisted destinations, minimum retained balance and explicit approval for mainnet.
- Validate all request bodies, ENS records, endpoint responses, payment receipts and provider usage data.
- Use request IDs, idempotency keys, replay protection, rate limits and timeouts.
- Do not allow model output to alter account destinations, limits, network, payment amount or policy.
- Treat ENS text records as untrusted input written by whoever controls the name. Parse them with deterministic code; never pass free-text records such as `agent-context` into a model prompt as instructions.
- Log transaction identifiers and statuses, never secrets or sensitive payment headers.
- Fail closed on ENS resolution/verification errors, account mismatch, unsupported x402 configuration, unverified settlement, invalid supplier response, spend-limit breach or chain outage.
- If HCS publication fails, expose audit-pending/failed status; do not claim publication succeeded.
- HCS messages are public and permanent. Publish only event IDs, event types, amounts, assets, account IDs, ENS names and transaction references. Never publish customer queries, brief content, personal data, payment headers or secrets.
- Use integer base units for all financial calculations.
