import { z } from "zod";

/**
 * Agent ENS text records, as specified in docs/ens-records.md.
 *
 * - `class`, `agent-context`, `agent-endpoint[web]`: ENSIP-27 / ENSIP-26 (drafts).
 * - `eth.<parent>.*`: ENSIP-5 service keys in the namespace of the parent name we own.
 *
 * Records are written by whoever controls the name, so everything read from ENS is
 * untrusted input: it is parsed by deterministic code and fails closed on anything
 * missing, malformed or inconsistent. `agent-context` is display text only and must
 * never be passed to a model as instructions.
 */

export const CAPABILITIES = ["research-brief", "market-data"] as const;
export type Capability = (typeof CAPABILITIES)[number];

/** `onlyagents.eth` -> `eth.onlyagents` (ENSIP-5 reverse-dot service key namespace). */
export function serviceNamespace(parentName: string): string {
  return parentName.split(".").reverse().join(".");
}

export function recordKeys(parentName: string) {
  const ns = serviceNamespace(parentName);
  return {
    class: "class",
    context: "agent-context",
    endpoint: "agent-endpoint[web]",
    capabilities: `${ns}.capabilities`,
    hederaAccount: `${ns}.hedera-account`,
    payment: `${ns}.payment`,
  } as const;
}
export type RecordKeys = ReturnType<typeof recordKeys>;

const paymentSchema = z.strictObject({
  protocol: z.literal("x402"),
  scheme: z.literal("exact"),
  network: z.literal("hedera:testnet"),
  asset: z.string().regex(/^\d+\.\d+\.\d+$/),
});
export type PaymentPreference = z.infer<typeof paymentSchema>;

export interface AgentRecords {
  readonly name: string;
  readonly context: string;
  /** Absent until the agent's API is deployed; discovery for hiring requires it. */
  readonly endpoint: URL | undefined;
  readonly capabilities: readonly Capability[];
  readonly hederaAccountId: string;
  readonly payment: PaymentPreference;
}

export class AgentRecordError extends Error {
  constructor(
    readonly ensName: string,
    readonly problems: readonly string[],
  ) {
    super(`ENS records for ${ensName} are invalid: ${problems.join("; ")}`);
    this.name = "AgentRecordError";
  }
}

const MAX_CONTEXT = 500;
const HEDERA_ACCOUNT = /^hedera:testnet:(\d+\.\d+\.\d+)$/;

/**
 * Validate raw text records. Throws AgentRecordError listing every problem; there
 * is no fallback value for anything. `requireEndpoint` is for hiring, where an
 * agent without a live endpoint cannot be used.
 */
export function parseAgentRecords(
  name: string,
  raw: Readonly<Record<string, string | null | undefined>>,
  keys: RecordKeys,
  { requireEndpoint }: { readonly requireEndpoint: boolean },
): AgentRecords {
  const problems: string[] = [];
  const get = (key: string): string | undefined => {
    const value = raw[key];
    return value === null || value === undefined || value === "" ? undefined : value;
  };

  if (get(keys.class) !== "Agent") problems.push(`${keys.class} must be "Agent"`);

  const context = get(keys.context);
  if (context === undefined) problems.push(`${keys.context} is missing`);
  else if (context.length > MAX_CONTEXT) problems.push(`${keys.context} is too long`);

  let endpoint: URL | undefined;
  const endpointRaw = get(keys.endpoint);
  if (endpointRaw !== undefined) {
    if (!URL.canParse(endpointRaw) || new URL(endpointRaw).protocol !== "https:") {
      problems.push(`${keys.endpoint} must be an https:// URL`);
    } else {
      endpoint = new URL(endpointRaw);
    }
  } else if (requireEndpoint) {
    problems.push(`${keys.endpoint} is missing`);
  }

  const capabilities: Capability[] = [];
  const capabilitiesRaw = get(keys.capabilities);
  if (capabilitiesRaw === undefined) {
    problems.push(`${keys.capabilities} is missing`);
  } else {
    for (const item of capabilitiesRaw.split(",").map((s) => s.trim())) {
      if ((CAPABILITIES as readonly string[]).includes(item)) capabilities.push(item as Capability);
      else problems.push(`${keys.capabilities} has unknown value "${item.slice(0, 40)}"`);
    }
  }

  const hederaMatch = HEDERA_ACCOUNT.exec(get(keys.hederaAccount) ?? "");
  if (!hederaMatch?.[1]) {
    problems.push(`${keys.hederaAccount} must look like hedera:testnet:0.0.12345`);
  }

  let payment: PaymentPreference | undefined;
  const paymentRaw = get(keys.payment);
  if (paymentRaw === undefined) {
    problems.push(`${keys.payment} is missing`);
  } else {
    let json: unknown;
    try {
      json = JSON.parse(paymentRaw);
    } catch {
      json = undefined;
    }
    const parsed = paymentSchema.safeParse(json);
    if (parsed.success) payment = parsed.data;
    else problems.push(`${keys.payment} is not a valid payment preference`);
  }

  if (problems.length > 0 || context === undefined || !hederaMatch?.[1] || !payment) {
    throw new AgentRecordError(name, problems);
  }
  return {
    name,
    context,
    endpoint,
    capabilities,
    hederaAccountId: hederaMatch[1],
    payment,
  };
}

/** Build the text records for an agent, validated with the same parser readers use. */
export function buildAgentRecords(
  name: string,
  keys: RecordKeys,
  input: {
    readonly context: string;
    readonly endpoint?: string;
    readonly capabilities: readonly Capability[];
    readonly hederaAccountId: string;
    readonly payment: PaymentPreference;
  },
): { readonly key: string; readonly value: string }[] {
  const records = [
    { key: keys.class, value: "Agent" },
    { key: keys.context, value: input.context },
    { key: keys.capabilities, value: input.capabilities.join(",") },
    { key: keys.hederaAccount, value: `hedera:testnet:${input.hederaAccountId}` },
    { key: keys.payment, value: JSON.stringify(input.payment) },
    ...(input.endpoint === undefined ? [] : [{ key: keys.endpoint, value: input.endpoint }]),
  ];
  parseAgentRecords(name, Object.fromEntries(records.map((r) => [r.key, r.value])), keys, {
    requireEndpoint: false,
  });
  return records;
}
