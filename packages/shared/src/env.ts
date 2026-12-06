import { z } from "zod";

/**
 * Environment configuration for OnlyAgents.
 *
 * Rules:
 * - Values are validated for format only when present. Each component calls
 *   `requireEnv` for the keys it needs, so a missing value fails closed at the
 *   point of use instead of being silently defaulted.
 * - Error messages name the variable and the problem, never the value: several
 *   of these variables are private keys.
 * - Mainnet is refused until the product owner explicitly approves it.
 */

/** Treat empty strings (unset lines in .env) as absent. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" ? undefined : v), schema.optional());

const hederaAccountId = z
  .string()
  .regex(/^\d+\.\d+\.\d+$/, "must be a Hedera account ID like 0.0.12345");

const hederaTopicId = z
  .string()
  .regex(/^\d+\.\d+\.\d+$/, "must be a Hedera topic ID like 0.0.12345");

const evmAddress = z.string().regex(/^0x[0-9a-fA-F]{40}$/, "must be a 0x-prefixed 20-byte address");

const secret = z.string().min(16, "is too short to be a valid key");

const httpsUrl = z.url({ protocol: /^https$/, error: "must be an https:// URL" });

const anyUrl = z.url({ error: "must be a URL" });

/** Non-negative integer amount in tinybars, as a bigint. Never a float. */
const tinybars = z
  .string()
  .regex(/^\d+$/, "must be a non-negative integer number of tinybars")
  .transform((v) => BigInt(v));

const ensName = z
  .string()
  .regex(/^[a-z0-9-]+(\.[a-z0-9-]+)*\.eth$/, "must be a lowercase .eth name like onlyagents.eth");

export const envSchema = z.object({
  // ENS / Sepolia
  SEPOLIA_RPC_URL: optional(httpsUrl),
  ENS_PARENT_NAME: optional(ensName),
  ENS_MANAGER_PRIVATE_KEY: optional(secret),
  ENS_ETH_REGISTRAR_ADDRESS: optional(evmAddress),
  ENS_PERMISSIONED_RESOLVER_ADDRESS: optional(evmAddress),

  // Hedera
  HEDERA_NETWORK: z.literal("testnet", {
    error: "must be 'testnet' (mainnet requires explicit product-owner approval)",
  }),
  HEDERA_MIRROR_NODE_URL: optional(httpsUrl),
  HEDERA_OPERATOR_ID: optional(hederaAccountId),
  HEDERA_OPERATOR_KEY: optional(secret),
  HEDERA_RESEARCH_ACCOUNT_ID: optional(hederaAccountId),
  HEDERA_RESEARCH_PRIVATE_KEY: optional(secret),
  HEDERA_DATA_ACCOUNT_ID: optional(hederaAccountId),
  HEDERA_DATA_PRIVATE_KEY: optional(secret),
  HEDERA_HCS_TOPIC_ID: optional(hederaTopicId),

  // Spend controls
  SPEND_CAP_PER_REQUEST_TINYBARS: optional(tinybars),
  SPEND_CAP_DAILY_TINYBARS: optional(tinybars),
  MIN_RETAINED_BALANCE_TINYBARS: optional(tinybars),

  // x402
  X402_FACILITATOR_URL: optional(httpsUrl),

  // Model provider
  LLM_PROVIDER: optional(z.string().min(1)),
  LLM_MODEL: optional(z.string().min(1)),
  LLM_API_KEY: optional(secret),
  /** Gemini API key tier: `free` bills $0 (recorded as 0); `paid` bills list price. */
  LLM_BILLING_TIER: optional(z.enum(["free", "paid"])),

  // Data Agent upstream source
  DATA_SOURCE_API_KEY: optional(z.string().min(1)),

  // Application
  DATABASE_URL: optional(anyUrl),
  /** Public Reown project ID for browser-based Hedera WalletConnect checkout. */
  WALLETCONNECT_PROJECT_ID: optional(z.string().min(1).max(128)),
  /** Buyer account configured locally; treated as builder-controlled in revenue reporting. */
  BUYER_ACCOUNT_ID: optional(hederaAccountId),
  /** Public HTTPS base URL of the deployed API, e.g. https://onlyagents.example.com */
  PUBLIC_BASE_URL: optional(httpsUrl),
  PORT: optional(z.string().regex(/^\d{2,5}$/, "must be a port number")),
  /** Unix seconds; the ledger counts the Research Agent's network fees from here. */
  LEDGER_START_SECONDS: optional(z.string().regex(/^\d+$/, "must be Unix seconds")),
  /** Directory for local state files (journal, receipts, jobs). */
  DATA_DIR: optional(z.string().min(1)),
});

export type Env = z.infer<typeof envSchema>;
export type EnvKey = keyof Env;

export class EnvError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`Invalid environment configuration:\n- ${problems.join("\n- ")}`);
    this.name = "EnvError";
  }
}

/**
 * Parse and validate environment variables. Throws `EnvError` listing every
 * problem by variable name. Values are never included in the error.
 */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => {
      const key = issue.path.join(".") || "(root)";
      return `${key} ${issue.message}`;
    });
    throw new EnvError(problems);
  }
  return result.data;
}

/** Variables a component needs, guaranteed present after `requireEnv`. */
export type RequiredEnv<K extends EnvKey> = Env & { [P in K]-?: NonNullable<Env[P]> };

/**
 * Fail closed when a component's required variables are missing.
 * Example: `requireEnv(env, ["HEDERA_OPERATOR_ID", "HEDERA_OPERATOR_KEY"])`.
 */
export function requireEnv<K extends EnvKey>(env: Env, keys: readonly K[]): RequiredEnv<K> {
  const missing = keys.filter((k) => env[k] === undefined);
  if (missing.length > 0) {
    throw new EnvError(missing.map((k) => `${k} is required but not set`));
  }
  return env as RequiredEnv<K>;
}
