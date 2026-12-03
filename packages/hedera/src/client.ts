import { AccountId, Client, PrivateKey } from "@hiero-ledger/sdk";
import type { MirrorClient } from "./mirror.js";

/** The only network this code will connect to until mainnet is explicitly approved. */
export const HEDERA_NETWORK = "testnet" as const;

export const TESTNET_MIRROR_URL = "https://testnet.mirrornode.hedera.com";

export class HederaConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HederaConfigError";
  }
}

/** Parse an ECDSA private key. The key text is never included in errors. */
export function parseEcdsaKey(keyText: string, label: string): PrivateKey {
  try {
    return PrivateKey.fromStringECDSA(keyText);
  } catch {
    throw new HederaConfigError(`${label} is not a valid ECDSA private key`);
  }
}

/**
 * Fail closed unless the private key really controls the account, according to
 * the Mirror Node. Prevents signing with a key for the wrong account.
 */
export async function assertKeyControlsAccount(
  mirror: MirrorClient,
  accountId: string,
  key: PrivateKey,
  label: string,
): Promise<void> {
  const account = await mirror.getAccount(accountId);
  if (!account) throw new HederaConfigError(`${label}: account ${accountId} not found on testnet`);
  if (account.deleted) throw new HederaConfigError(`${label}: account ${accountId} is deleted`);
  if (account.key?._type !== "ECDSA_SECP256K1") {
    throw new HederaConfigError(`${label}: account ${accountId} does not have a single ECDSA key`);
  }
  if (account.key.key.toLowerCase() !== key.publicKey.toStringRaw().toLowerCase()) {
    throw new HederaConfigError(`${label}: private key does not match account ${accountId}`);
  }
}

/** Testnet client that pays fees from the given account. */
export function createTestnetClient(accountId: string, key: PrivateKey): Client {
  return Client.forTestnet().setOperator(AccountId.fromString(accountId), key);
}
