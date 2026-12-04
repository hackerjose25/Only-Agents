/**
 * M1 setup and proof for agent subnames on ENSv2 Sepolia.
 *
 *   pnpm ens create-manager   generate a fresh ENS manager key into .env; print its address only
 *   pnpm ens status           manager address, Sepolia balance, ROLE_SET_TEXT, resolvers
 *   pnpm ens grant-page       local page for the name owner to grant ROLE_SET_TEXT and send gas
 *   pnpm ens write-records    write research/data agent records in one transaction, then read back
 *                             (includes agent-endpoint[web] = PUBLIC_BASE_URL/research|/data when set)
 *   pnpm ens resolve <label>  discover an agent from live ENS and validate its records
 *
 * The manager key is a fresh, test-only key. It only ever gets ROLE_SET_TEXT on the
 * parent's resolver (revocable by the owner). It is never printed.
 */
import { createServer } from "node:http";
import { resolve } from "node:path";
import { loadEnv, requireEnv, saveToEnvFile, type Env } from "@onlyagents/shared";
import { MirrorClient, TESTNET_MIRROR_URL } from "@onlyagents/hedera";
import {
  createWalletClient,
  encodeFunctionData,
  formatEther,
  http,
  parseEther,
  type Address,
  type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import {
  buildAgentRecords,
  createSepoliaClient,
  encodeSetRecords,
  getResolver,
  permissionedResolverAbi,
  readTextRecords,
  recordKeys,
  resolveAgent,
  ROLE_SET_TEXT,
  type PaymentPreference,
} from "../src/index.js";

const ENV_PATH = resolve(import.meta.dirname, "../../../.env");
const ETHERSCAN = "https://sepolia.etherscan.io";
const GAS_TOP_UP = "0.02";

/* eslint-disable no-console -- CLI output; never prints secrets */
const log = (line: string) => {
  console.log(line);
};

function managerAccount(env: Env) {
  const key = requireEnv(env, ["ENS_MANAGER_PRIVATE_KEY"]).ENS_MANAGER_PRIVATE_KEY;
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) {
    throw new Error("ENS_MANAGER_PRIVATE_KEY must be a 0x-prefixed 32-byte hex key");
  }
  return privateKeyToAccount(key as Hex);
}

/** Native HBAR, provisional until a paid x402 test proves it (see docs/ens-records.md). */
const PAYMENT: PaymentPreference = {
  protocol: "x402",
  scheme: "exact",
  network: "hedera:testnet",
  asset: "0.0.0",
};

function grantPage(params: {
  parent: string;
  resolver: Address;
  owner: Address;
  manager: Address;
}): string {
  const grantData = encodeFunctionData({
    abi: permissionedResolverAbi,
    functionName: "grantRootRoles",
    args: [ROLE_SET_TEXT, params.manager],
  });
  const config = JSON.stringify({
    chainId: "0xaa36a7",
    owner: params.owner.toLowerCase(),
    grant: { to: params.resolver, data: grantData },
    fund: { to: params.manager, value: `0x${parseEther(GAS_TOP_UP).toString(16)}` },
    explorer: ETHERSCAN,
  });
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>OnlyAgents: grant ENS record role</title>
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:720px;margin:40px auto;padding:0 16px}
code{background:#f2f2f2;padding:1px 4px;border-radius:3px;word-break:break-all}
button{font-size:15px;padding:8px 14px;margin:6px 0}#log{white-space:pre-wrap;background:#f7f7f7;padding:10px}</style></head>
<body>
<h1>Grant record-writing permission (Sepolia testnet)</h1>
<p>Connect the wallet that owns <b>${params.parent}</b>: <code>${params.owner}</code>.</p>
<ol>
<li><b>Grant ROLE_SET_TEXT</b> on the <code>${params.parent}</code> resolver <code>${params.resolver}</code>
to the OnlyAgents manager key <code>${params.manager}</code>. It lets that key write text records only.
You can revoke it later with <code>revokeRootRoles</code>.<br>
Call: <code>grantRootRoles(16, ${params.manager})</code><br><button id="grant">1. Grant role</button></li>
<li><b>Send ${GAS_TOP_UP} Sepolia ETH</b> to the manager key for gas.<br><button id="fund">2. Send gas</button></li>
</ol>
<p>Check each request in your wallet before approving it: Sepolia network, the addresses above, no other value.</p>
<div id="log">Not connected.</div>
<script>
const C = ${config};
const out = (t) => { document.getElementById("log").textContent += "\\n" + t; };
async function send(tx) {
  const eth = window.ethereum;
  if (!eth) { out("No wallet found. Open this page in a browser with MetaMask."); return; }
  const [from] = await eth.request({ method: "eth_requestAccounts" });
  if (from.toLowerCase() !== C.owner) { out("Connected " + from + " is not the owner " + C.owner + ". Switch accounts."); return; }
  if ((await eth.request({ method: "eth_chainId" })) !== C.chainId) {
    await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: C.chainId }] });
  }
  const hash = await eth.request({ method: "eth_sendTransaction", params: [{ from, ...tx }] });
  out("Sent: " + C.explorer + "/tx/" + hash);
}
document.getElementById("grant").onclick = () => send(C.grant).catch((e) => out("Error: " + e.message));
document.getElementById("fund").onclick = () => send(C.fund).catch((e) => out("Error: " + e.message));
</script></body></html>`;
}

async function main(): Promise<void> {
  process.loadEnvFile(ENV_PATH);
  const env = loadEnv();
  const command = process.argv[2];

  if (command === "create-manager") {
    if (env.ENS_MANAGER_PRIVATE_KEY) {
      throw new Error("ENS_MANAGER_PRIVATE_KEY already set; refusing to replace it");
    }
    const key = generatePrivateKey();
    saveToEnvFile(ENV_PATH, { ENS_MANAGER_PRIVATE_KEY: key });
    log(`ENS manager key created and saved to .env (not printed).`);
    log(`Address: ${privateKeyToAccount(key).address}`);
    return;
  }

  const e = requireEnv(env, ["SEPOLIA_RPC_URL", "ENS_PARENT_NAME"]);
  const client = createSepoliaClient(e.SEPOLIA_RPC_URL);
  const parent = e.ENS_PARENT_NAME;
  const labels = ["research", "data"] as const;

  switch (command) {
    case "status": {
      const manager = managerAccount(env).address;
      const resolver = await getResolver(client, parent);
      const owner = await client.getEnsAddress({ name: parent });
      log(`Parent ${parent}: resolver ${resolver}, ETH address ${String(owner)}`);
      for (const label of labels) {
        log(`  ${label}.${parent}: resolver ${await getResolver(client, `${label}.${parent}`)}`);
      }
      const balance = await client.getBalance({ address: manager });
      const canWrite = await client.readContract({
        address: resolver,
        abi: permissionedResolverAbi,
        functionName: "hasRootRoles",
        args: [ROLE_SET_TEXT, manager],
      });
      log(`Manager ${manager}: ${formatEther(balance)} ETH, ROLE_SET_TEXT: ${String(canWrite)}`);
      return;
    }

    case "grant-page": {
      const manager = managerAccount(env).address;
      const resolver = await getResolver(client, parent);
      const owner = await client.getEnsAddress({ name: parent });
      if (!owner) throw new Error(`${parent} has no ETH address to identify its owner`);
      const ownerIsAdmin = await client.readContract({
        address: resolver,
        abi: permissionedResolverAbi,
        functionName: "hasRootRoles",
        args: [ROLE_SET_TEXT << 128n, owner],
      });
      if (!ownerIsAdmin) throw new Error(`${owner} cannot grant ROLE_SET_TEXT on ${resolver}`);
      const html = grantPage({ parent, resolver, owner, manager });
      const server = createServer((_req, res) => {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(html);
      });
      server.listen(4173, "127.0.0.1", () => {
        log("Open http://127.0.0.1:4173 in the browser where your wallet is installed.");
        log("Press Ctrl+C here when both transactions are confirmed.");
      });
      return;
    }

    case "write-records": {
      const h = requireEnv(env, ["HEDERA_RESEARCH_ACCOUNT_ID", "HEDERA_DATA_ACCOUNT_ID"]);
      const mirror = new MirrorClient({
        baseUrl: env.HEDERA_MIRROR_NODE_URL ?? TESTNET_MIRROR_URL,
      });
      for (const id of [h.HEDERA_RESEARCH_ACCOUNT_ID, h.HEDERA_DATA_ACCOUNT_ID]) {
        const account = await mirror.getAccount(id);
        if (!account || account.deleted) throw new Error(`Hedera account ${id} not found`);
      }

      // The live endpoint is published only once the service is deployed (PUBLIC_BASE_URL).
      const base = env.PUBLIC_BASE_URL?.replace(/\/+$/, "");
      if (base !== undefined && !base.startsWith("https://"))
        throw new Error("PUBLIC_BASE_URL must be https:// to publish as agent-endpoint[web]");
      const endpoint = (path: string) => (base === undefined ? {} : { endpoint: `${base}${path}` });
      if (base === undefined)
        log("PUBLIC_BASE_URL is not set: agent-endpoint[web] left unchanged.");

      const account = managerAccount(env);
      const keys = recordKeys(parent);
      const resolver = await getResolver(client, parent);
      for (const label of labels) {
        const sub = await getResolver(client, `${label}.${parent}`);
        if (sub !== resolver) throw new Error(`${label}.${parent} uses another resolver (${sub})`);
      }
      const entries = [
        {
          name: `research.${parent}`,
          records: buildAgentRecords(`research.${parent}`, keys, {
            context:
              "OnlyAgents Research Agent (testnet). Sells paid research briefs to outside customers via x402 on Hedera.",
            ...endpoint("/research"),
            capabilities: ["research-brief"],
            hederaAccountId: h.HEDERA_RESEARCH_ACCOUNT_ID,
            payment: PAYMENT,
          }),
        },
        {
          name: `data.${parent}`,
          records: buildAgentRecords(`data.${parent}`, keys, {
            context:
              "OnlyAgents Data Agent (testnet). Sells market and price data to the Research Agent for HBAR.",
            ...endpoint("/data"),
            capabilities: ["market-data"],
            hederaAccountId: h.HEDERA_DATA_ACCOUNT_ID,
            payment: PAYMENT,
          }),
        },
      ];

      // Only write what differs from the live records, so a rerun is a no-op.
      let writtenAt: bigint | undefined;
      const pending = [];
      for (const entry of entries) {
        const live = await readTextRecords(client, entry.name, keys);
        const changed = entry.records.filter((r) => live[r.key] !== r.value);
        if (changed.length > 0) pending.push({ name: entry.name, records: changed });
      }
      if (pending.length === 0) {
        log("All records already match; nothing to write.");
      } else {
        const canWrite = await client.readContract({
          address: resolver,
          abi: permissionedResolverAbi,
          functionName: "hasRootRoles",
          args: [ROLE_SET_TEXT, account.address],
        });
        if (!canWrite) {
          throw new Error(`Manager ${account.address} lacks ROLE_SET_TEXT; run grant-page first`);
        }
        const data = encodeSetRecords(pending);
        const wallet = createWalletClient({
          account,
          chain: sepolia,
          transport: http(e.SEPOLIA_RPC_URL),
        });
        // estimateGas simulates the call and fails before anything is sent if it would revert.
        const gas = await client.estimateGas({ account, to: resolver, data });
        const hash = await wallet.sendTransaction({ to: resolver, data, gas: (gas * 12n) / 10n });
        log(`Sent ${String(pending.flatMap((p) => p.records).length)} record(s): ${hash}`);
        const receipt = await client.waitForTransactionReceipt({ hash });
        if (receipt.status !== "success") throw new Error(`Transaction ${hash} reverted`);
        writtenAt = receipt.blockNumber;
        log(`Confirmed in block ${receipt.blockNumber.toString()}  ${ETHERSCAN}/tx/${hash}`);
      }

      // Independent readback through the Universal Resolver.
      for (const entry of entries) {
        const live = await readTextRecords(client, entry.name, keys, writtenAt);
        const wrong = entry.records.filter((r) => live[r.key] !== r.value).map((r) => r.key);
        if (wrong.length > 0)
          throw new Error(`${entry.name} readback mismatch: ${wrong.join(", ")}`);
        log(`${entry.name}: ${String(entry.records.length)} records read back and match`);
      }
      return;
    }

    case "resolve": {
      const label = process.argv[3];
      if (!label) throw new Error("Usage: pnpm ens resolve <label>");
      const agent = await resolveAgent(client, parent, label, { requireEndpoint: false });
      log(agent.name);
      log(`  capabilities:   ${agent.capabilities.join(", ")}`);
      log(`  hedera account: ${agent.hederaAccountId}`);
      log(`  payment:        ${JSON.stringify(agent.payment)}`);
      log(`  endpoint:       ${agent.endpoint?.href ?? "(not set: required before hiring)"}`);
      return;
    }

    default:
      throw new Error(
        "Usage: pnpm ens <create-manager|status|grant-page|write-records|resolve <label>>",
      );
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? `${error.name}: ${error.message}` : "Unknown error");
  process.exitCode = 1;
});
