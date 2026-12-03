import {
  createPublicClient,
  encodeFunctionData,
  http,
  parseAbi,
  toHex,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { sepolia } from "viem/chains";
import { normalize, packetToBytes } from "viem/ens";
import { parseAgentRecords, recordKeys, type AgentRecords, type RecordKeys } from "./records.js";

/**
 * ENSv2 on Sepolia. Reads go through the Universal Resolver at viem's built-in
 * address (ENS docs: do not hardcode it). The resolver for a name is always looked
 * up live; subnames without their own resolver are served by the parent's
 * Permissioned Resolver through wildcard resolution (ENSIP-10).
 *
 * Signatures checked against the verified PermissionedResolverImpl ABI on Sourcify
 * (Sepolia 0x115eb53f0c60696633855f90b138178fb40b2b2c) and
 * https://docs.ens.domains/ensv2/permissioned-resolver
 */
export const permissionedResolverAbi = parseAbi([
  "function setText(bytes name, string key, string value)",
  "function multicall(bytes[] calls) returns (bytes[])",
  "function hasRootRoles(uint256 roleBitmap, address account) view returns (bool)",
  "function grantRootRoles(uint256 roleBitmap, address account) returns (bool)",
  "function revokeRootRoles(uint256 roleBitmap, address account) returns (bool)",
]);

/** Permissioned Resolver role: write text records (docs: ROLE_SET_TEXT = 1 << 4). */
export const ROLE_SET_TEXT = 1n << 4n;

export function createSepoliaClient(rpcUrl: string): PublicClient {
  return createPublicClient({ chain: sepolia, transport: http(rpcUrl, { timeout: 15_000 }) });
}

/** DNS wire-format name, as the ENSv2 setters take it (not a namehash). */
export function dnsEncode(name: string): Hex {
  return toHex(packetToBytes(normalize(name)));
}

export async function getResolver(client: PublicClient, name: string): Promise<Address> {
  const resolver = await client.getEnsResolver({ name: normalize(name) });
  if (/^0x0{40}$/i.test(resolver)) throw new Error(`${name} has no resolver`);
  return resolver;
}

/** One multicall that sets every record of every listed name. */
export function encodeSetRecords(
  entries: readonly {
    readonly name: string;
    readonly records: readonly { key: string; value: string }[];
  }[],
): Hex {
  const calls = entries.flatMap(({ name, records }) =>
    records.map(({ key, value }) =>
      encodeFunctionData({
        abi: permissionedResolverAbi,
        functionName: "setText",
        args: [dnsEncode(name), key, value],
      }),
    ),
  );
  return encodeFunctionData({
    abi: permissionedResolverAbi,
    functionName: "multicall",
    args: [calls],
  });
}

export async function readTextRecords(
  client: PublicClient,
  name: string,
  keys: RecordKeys,
  /** Read at this block, so a lagging RPC node cannot return pre-write state. */
  blockNumber?: bigint,
): Promise<Record<string, string | null>> {
  const normalized = normalize(name);
  const at = blockNumber === undefined ? {} : { blockNumber };
  const entries = await Promise.all(
    Object.values(keys).map(
      async (key) => [key, await client.getEnsText({ name: normalized, key, ...at })] as const,
    ),
  );
  return Object.fromEntries(entries);
}

/**
 * Discover an agent from live ENS: `<label>.<parent>`. Throws on any resolution
 * or validation failure; there is no fallback.
 */
export async function resolveAgent(
  client: PublicClient,
  parentName: string,
  label: string,
  options: { readonly requireEndpoint: boolean },
): Promise<AgentRecords> {
  if (!/^[a-z0-9-]+$/.test(label)) throw new Error(`Invalid agent label "${label}"`);
  const name = `${label}.${parentName}`;
  const keys = recordKeys(parentName);
  return parseAgentRecords(name, await readTextRecords(client, name, keys), keys, options);
}
