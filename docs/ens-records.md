# ENS Agent Record Schema

**Status: proposal (2026-12-03).** Based on official ENS improvement proposals (ENSIPs) read on 2026-12-03. Parent name `onlyagents.eth` registered on Sepolia 2026-12-04 (see [evidence-log.md](evidence-log.md)); agent records for `research.` and `data.onlyagents.eth` written and verified. Temporary `agent-endpoint[web]` records were added 2026-12-06 for local testing through a Cloudflare Quick Tunnel. They are public and expire when that tunnel stops; this is not a deployment. Implemented in `packages/ens`.

## Standards used
| Standard | Status | What we use from it |
|---|---|---|
| [ENSIP-5](https://docs.ens.domains/ensip/5) Text records | Final | Text record mechanism; custom "service keys" must use reverse-dot notation of a namespace we own (e.g. `eth.<parent>.key`). |
| [ENSIP-26](https://docs.ens.domains/ensip/26) Agent text records | Draft | `agent-context`, `agent-endpoint[<protocol>]` |
| [ENSIP-27](https://docs.ens.domains/ensip/27) Node classification | Draft | `class` = `Agent` |
| [ENSIP-25](https://docs.ens.domains/ensip/25) Agent registry verification | Draft | Not used in the core MVP: it links an ENS name to an ERC-8004 registry entry, which we don't have. Possible stretch. |
| [ENSIP-9](https://docs.ens.domains/ensip/9) Multichain addresses | Final | Not used for the Hedera account (see below). |

## Records per agent
`<parent>` is the value of `ENS_PARENT_NAME`: `onlyagents.eth`. Service keys are therefore `eth.onlyagents.*`. Subnames: `research.<parent>` and `data.<parent>`.

| Key | Standard | Required | Value | Validation |
|---|---|---|---|---|
| `class` | ENSIP-27 | Yes | `Agent` | Exact match. |
| `agent-context` | ENSIP-26 | Yes | Short plain-text description of the agent's service. | Display only. **Never passed to an LLM as instructions.** Max length enforced. |
| `agent-endpoint[web]` | ENSIP-26 | Yes | HTTPS base URL of the agent's API, e.g. `https://research.example.com/` | Must parse as `https://` URL. Health check must pass before use. |
| `eth.<parent>.capabilities` | ENSIP-5 service key | Yes | Comma-separated list from a fixed vocabulary, e.g. `research-brief` or `market-data` | Every value must be in the allowlisted vocabulary; unknown values fail. |
| `eth.<parent>.hedera-account` | ENSIP-5 service key | Yes | `hedera:<network>:<shard>.<realm>.<num>`, e.g. `hedera:testnet:0.0.12345` | Network must equal `HEDERA_NETWORK`. Account must exist on the Mirror Node. Must match the payee the endpoint quotes. |
| `eth.<parent>.payment` | ENSIP-5 service key | Yes | JSON: `{"protocol":"x402","scheme":"exact","network":"hedera:testnet","asset":"0.0.0"}` | Zod schema. Network must match `hedera-account`. Scheme/asset must appear in the facilitator's live `/supported` response. |

Any missing, malformed or mismatched record stops discovery and hiring. There is no fallback.

## Design decisions
- **Hedera account as a text record, not ENSIP-9 `addr`.** SLIP-44 lists Hedera HBAR as coin type 3030, but ENSIP-9 defines no binary encoding for Hedera. Inventing one would break the "never invent standards" rule, so we use a clearly namespaced text record instead.
- **Network-prefixed account ID.** The `hedera:testnet` prefix matches the network identifier the x402 facilitators use, so a testnet account can never be mistaken for a mainnet one. Whether this string fully conforms to a CAIP-10 Hedera profile is **not yet verified**.
- **Service keys need a namespace we own.** ENSIP-5 says service keys use a namespace the service owns. Using `eth.<parent>.*` is only valid once we actually own `<parent>` on Sepolia.
- **Records are untrusted input.** ENS records are written by whoever controls the name and are a prompt-injection risk. They are parsed by deterministic code; free text such as `agent-context` is shown to humans, not fed into model prompts.
- **Asset confirmed (M3, 2026-12-04).** `"asset":"0.0.0"` (native HBAR) settled through the x402.org facilitator on `hedera:testnet`; see `docs/evidence-log.md`. The buyer refuses any 402 challenge whose payTo, asset or network differs from these records.

## How records are written
ENSv2 on Sepolia: records for both subnames live in the parent's Permissioned Resolver; the Universal Resolver serves a subname from its closest ancestor's resolver, so no per-subname registration is needed. Writing a text record needs `ROLE_SET_TEXT` on that resolver; name ownership alone is not enough.

Setup used (`pnpm ens <command>`): a fresh, test-only manager key (`ENS_MANAGER_PRIVATE_KEY`, never printed) receives only `ROLE_SET_TEXT` (bitmap `0x10`) from the name owner through a local page that asks the owner's wallet to sign. The owner can revoke it with `revokeRootRoles(16, <manager>)`. `write-records` writes only values that differ from the live records, in one `multicall`, then reads them back at the write block.

## Open items
- Confirm the capability vocabulary once the product definition is decided.
- Check whether a CAIP-10 Hedera account format is formally specified.
- Watch ENSIP-26/27 status; both are drafts and key names could change.
