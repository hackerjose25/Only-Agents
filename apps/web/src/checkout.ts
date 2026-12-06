import { decodePaymentRequiredHeader, decodePaymentResponseHeader } from "@x402/core/http";
import type { PaymentRequirements } from "@x402/core/types";
import {
  mirrorTransactionId,
  researchBriefResourceUrl,
  selectEnsVerifiedHbarRequirement,
  verifyMirrorHbarPayment,
  type EnsPayment,
} from "./checkout-policy.js";

interface CheckoutConfig {
  readonly topicId: string;
  readonly walletConnectProjectId: string | null;
  readonly mirrorNodeUrl: string;
  readonly maxPaymentTinybars: string;
  readonly researchEnsName: string;
  readonly researchEndpointOrigin: string;
}

declare global {
  interface Window {
    ONLYAGENTS_CONFIG?: CheckoutConfig;
  }
}

interface Prompt {
  readonly asset: "HBAR" | "SAUCE" | "PACK" | "USDC";
  readonly text: string;
}

interface ResearchAgentView extends EnsPayment {
  readonly name: string;
  readonly capabilities: readonly string[];
}

interface CustomerPaymentEvidence {
  readonly transactionId: string;
  readonly payer: string;
  readonly payTo: string;
  readonly amountTinybars: string;
  readonly consensusTimestamp: string;
  readonly hashscan: string;
  readonly network: string;
}

interface BriefResponse {
  readonly jobId: string;
  readonly asset: string;
  readonly brief: unknown;
  readonly sources: readonly string[];
  readonly limitations: readonly string[];
  readonly evidence: {
    readonly customerPayment: CustomerPaymentEvidence;
  };
}

const config = window.ONLYAGENTS_CONFIG;
const prompts: readonly Prompt[] = [
  { asset: "HBAR", text: "Give me a market snapshot for HBAR" },
  { asset: "SAUCE", text: "How is SAUCE trading?" },
  { asset: "PACK", text: "Give me a market brief on PACK" },
  { asset: "USDC", text: "Review USDC's market snapshot" },
];
const chatLog = document.getElementById("chatLog");
const promptButtons = [...document.querySelectorAll<HTMLButtonElement>("#chatPrompts button")];
let walletClient: typeof import("./wallet.js") | undefined;
let paymentAttempted = false;
let quoteInProgress = false;

const node = (tag: string, text?: string, className?: string): HTMLElement => {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
};

function appendMessage(text: string, role: "assistant" | "user"): HTMLElement {
  if (!chatLog) throw new Error("Research chat is unavailable");
  const message = node("div", text, `chat-message ${role}`);
  chatLog.append(message);
  chatLog.scrollTop = chatLog.scrollHeight;
  return message;
}

function hbar(tinybars: string): string {
  const amount = BigInt(tinybars);
  const whole = amount / 100_000_000n;
  const fraction = (amount % 100_000_000n).toString().padStart(8, "0").replace(/0+$/, "");
  return `${fraction ? `${whole.toString()}.${fraction}` : whole.toString()} HBAR`;
}

function setPromptButtonsDisabled(disabled: boolean): void {
  for (const button of promptButtons) button.disabled = disabled;
}

function parseResearchAgent(value: unknown): ResearchAgentView {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("ENS discovery response is malformed");
  }
  const discovery = value as Record<string, unknown>;
  if (discovery.source !== "live ENS (Sepolia)") {
    throw new Error("Research Agent identity was not resolved from live ENS records");
  }
  const research = discovery.research;
  if (typeof research !== "object" || research === null || Array.isArray(research)) {
    throw new Error("Research Agent ENS record is missing");
  }
  const agent = research as Record<string, unknown>;
  const payment = agent.payment;
  if (typeof payment !== "object" || payment === null || Array.isArray(payment)) {
    throw new Error("Research Agent payment preference is missing");
  }
  const preferences = payment as Record<string, unknown>;
  const name = agent.name;
  const protocol = preferences.protocol;
  const scheme = preferences.scheme;
  const network = preferences.network;
  const asset = preferences.asset;
  if (
    typeof name !== "string" ||
    name !== config?.researchEnsName ||
    typeof agent.endpoint !== "string" ||
    typeof agent.hederaAccountId !== "string" ||
    !Array.isArray(agent.capabilities) ||
    !agent.capabilities.includes("research-brief") ||
    protocol !== "x402" ||
    scheme !== "exact" ||
    network !== "hedera:testnet" ||
    typeof asset !== "string"
  ) {
    throw new Error("Research Agent records do not satisfy the supported checkout policy");
  }
  const endpoint = new URL(agent.endpoint);
  if (
    endpoint.protocol !== "https:" ||
    endpoint.origin !== config.researchEndpointOrigin ||
    endpoint.pathname.replace(/\/+$/, "") !== "/research"
  ) {
    throw new Error("ENS research endpoint does not match this verified service origin");
  }
  if (!/^\d+\.\d+\.\d+$/.test(agent.hederaAccountId)) {
    throw new Error("ENS Research Agent account ID is malformed");
  }
  return {
    endpoint: endpoint.href.replace(/\/+$/, ""),
    accountId: agent.hederaAccountId,
    payment: {
      protocol,
      scheme,
      network,
      asset,
    },
    name,
    capabilities: agent.capabilities.filter((item): item is string => typeof item === "string"),
  };
}

async function loadResearchAgent(): Promise<ResearchAgentView> {
  const response = await fetch("/agents", { cache: "no-store" });
  const data: unknown = await response.json();
  if (!response.ok) throw new Error("Live ENS discovery failed; checkout stopped");
  return parseResearchAgent(data);
}

function briefUrl(agent: ResearchAgentView, asset: Prompt["asset"]): URL {
  const base = `${agent.endpoint}/`;
  const url = new URL("brief", base);
  url.searchParams.set("asset", asset);
  return url;
}

async function fetchQuote(prompt: Prompt): Promise<{
  readonly agent: ResearchAgentView;
  readonly paymentRequired: ReturnType<typeof decodePaymentRequiredHeader>;
  readonly requirements: PaymentRequirements;
  readonly url: URL;
  readonly quotedAt: number;
}> {
  const agent = await loadResearchAgent();
  const url = briefUrl(agent, prompt.asset);
  const response = await fetch(url, { cache: "no-store", headers: { Accept: "application/json" } });
  const encoded = response.headers.get("PAYMENT-REQUIRED");
  if (response.status !== 402 || !encoded) {
    throw new Error(`Could not read the x402 quote (HTTP ${String(response.status)})`);
  }
  const paymentRequired = decodePaymentRequiredHeader(encoded);
  const { requirements } = selectEnsVerifiedHbarRequirement(
    paymentRequired,
    agent,
    researchBriefResourceUrl(agent.endpoint),
    BigInt(config?.maxPaymentTinybars ?? "0"),
  );
  return { agent, paymentRequired, requirements, url, quotedAt: Date.now() };
}

async function loadWalletClient(): Promise<typeof import("./wallet.js")> {
  walletClient ??= await import("./wallet.js");
  return walletClient;
}

async function confirmMirrorPayment(
  evidence: CustomerPaymentEvidence,
  expected: { readonly payer: string; readonly payTo: string; readonly amount: bigint },
): Promise<string> {
  if (
    evidence.network !== "hedera:testnet" ||
    evidence.payer !== expected.payer ||
    evidence.payTo !== expected.payTo ||
    !/^\d+$/.test(evidence.amountTinybars) ||
    BigInt(evidence.amountTinybars) !== expected.amount
  ) {
    throw new Error("Research response payment evidence does not match the approved quote");
  }
  const id = mirrorTransactionId(evidence.transactionId);
  const mirrorNodeUrl = config?.mirrorNodeUrl;
  if (!mirrorNodeUrl) throw new Error("Mirror Node configuration is unavailable");
  const endpoint = `${mirrorNodeUrl.replace(/\/+$/, "")}/api/v1/transactions/${id}?transactiontype=cryptotransfer`;
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const response = await fetch(endpoint, { cache: "no-store" });
    if (!response.ok && response.status !== 404) {
      throw new Error(`Mirror Node returned HTTP ${String(response.status)}`);
    }
    if (response.ok) {
      const value: unknown = await response.json();
      const timestamp = verifyMirrorHbarPayment(value, {
        transactionId: evidence.transactionId,
        payer: expected.payer,
        payTo: expected.payTo,
        amountTinybars: expected.amount,
        consensusTimestamp: evidence.consensusTimestamp,
      });
      if (timestamp) return timestamp;
    }
    await new Promise((resolve) => window.setTimeout(resolve, 1_500));
  }
  throw new Error("Mirror Node has not confirmed the payment yet");
}

function displayBrief(reply: HTMLElement, body: BriefResponse, timestamp: string): void {
  reply.textContent = "";
  reply.append(node("p", `Payment verified on Hedera testnet at ${timestamp}.`));
  reply.append(node("p", `Job ${body.jobId} · ${body.asset} market brief`));
  const brief = node(
    "pre",
    typeof body.brief === "string" ? body.brief : JSON.stringify(body.brief, null, 2),
  );
  reply.append(brief);
  reply.append(node("p", `Source URLs: ${body.sources.join(" · ")}`));
  reply.append(node("p", `Limitations: ${body.limitations.join(" ")}`));
  const evidenceLink = node("a", "View confirmed customer payment");
  if (
    /^https:\/\/hashscan\.io\/testnet\/transaction\//.test(body.evidence.customerPayment.hashscan)
  ) {
    evidenceLink.setAttribute("href", body.evidence.customerPayment.hashscan);
    evidenceLink.setAttribute("target", "_blank");
    evidenceLink.setAttribute("rel", "noopener");
    reply.append(evidenceLink);
  }
}

async function payAndResearch(
  prompt: Prompt,
  reply: HTMLElement,
  quote: Awaited<ReturnType<typeof fetchQuote>>,
  accountSelect: HTMLSelectElement,
  payButton: HTMLButtonElement,
): Promise<void> {
  if (Date.now() - quote.quotedAt >= quote.requirements.maxTimeoutSeconds * 1_000 - 15_000) {
    throw new Error("Quote expired; select the prompt again to obtain a fresh quote");
  }
  payButton.disabled = true;
  const currentAgent = await loadResearchAgent();
  if (
    currentAgent.accountId !== quote.agent.accountId ||
    currentAgent.payment.asset !== quote.agent.payment.asset ||
    currentAgent.payment.network !== quote.agent.payment.network ||
    currentAgent.endpoint !== quote.agent.endpoint
  ) {
    throw new Error("Live ENS payment records changed after the quote; request a fresh quote");
  }
  const { requirements } = selectEnsVerifiedHbarRequirement(
    quote.paymentRequired,
    currentAgent,
    researchBriefResourceUrl(currentAgent.endpoint),
    BigInt(config?.maxPaymentTinybars ?? "0"),
  );
  const { connectWallet, createPaymentHeader } = await loadWalletClient();
  const connected = await connectWallet(config?.walletConnectProjectId ?? "");
  const walletSigner = connected.find(
    (item) => item.getAccountId().toString() === accountSelect.value,
  );
  if (!walletSigner) throw new Error("Selected account is no longer connected");
  const payer = walletSigner.getAccountId().toString();
  const { header, transactionId } = await createPaymentHeader(
    walletSigner,
    payer,
    quote.paymentRequired,
    requirements,
  );
  paymentAttempted = true;
  setPromptButtonsDisabled(true);
  reply.append(
    node(
      "p",
      "Wallet signature received. Sending the x402 payment request; do not close this page.",
    ),
  );
  let response: Response;
  try {
    response = await fetch(quote.url, {
      headers: { Accept: "application/json", "PAYMENT-SIGNATURE": header },
      cache: "no-store",
    });
  } catch {
    throw new Error(
      `Payment result is uncertain. Do not pay again. Check the Hedera testnet wallet and contact the operator with transaction ID ${transactionId}.`,
    );
  }
  if (!response.ok) {
    const text = await response.text();
    let detail = `HTTP ${String(response.status)}`;
    try {
      const body: unknown = JSON.parse(text);
      if (
        typeof body === "object" &&
        body !== null &&
        "detail" in body &&
        typeof body.detail === "string"
      ) {
        detail = body.detail;
      } else if (
        typeof body === "object" &&
        body !== null &&
        "error" in body &&
        typeof body.error === "string"
      ) {
        detail = body.error;
      }
    } catch {
      detail = text.slice(0, 300);
    }
    throw new Error(
      `The Research Agent did not deliver a brief (${detail}). The payment may have settled; do not make another payment until this transaction is reconciled.`,
    );
  }
  const settlementHeader = response.headers.get("PAYMENT-RESPONSE");
  if (!settlementHeader) throw new Error("Payment response is missing its x402 settlement receipt");
  const settlement = decodePaymentResponseHeader(settlementHeader);
  if (!settlement.success) throw new Error("Facilitator did not report successful settlement");
  const body: unknown = await response.json();
  if (typeof body !== "object" || body === null || !("evidence" in body)) {
    throw new Error("Research response is missing payment evidence");
  }
  const result = body as BriefResponse;
  if (settlement.transaction !== result.evidence.customerPayment.transactionId) {
    throw new Error("x402 settlement receipt does not match the Research Agent payment evidence");
  }
  const timestamp = await confirmMirrorPayment(result.evidence.customerPayment, {
    payer,
    payTo: requirements.payTo,
    amount: BigInt(requirements.amount),
  });
  displayBrief(reply, result, timestamp);
  promptButtons.forEach((button) => {
    button.disabled = false;
  });
  paymentAttempted = false;
}

async function requestQuote(prompt: Prompt): Promise<void> {
  if (!config || quoteInProgress || paymentAttempted) return;
  quoteInProgress = true;
  setPromptButtonsDisabled(true);
  appendMessage(prompt.text, "user");
  const reply = appendMessage(
    "Resolving the Research Agent from ENS and checking the live x402 quote…",
    "assistant",
  );
  try {
    const quote = await fetchQuote(prompt);
    reply.textContent = "";
    reply.append(node("p", `Live quote for ${prompt.asset}: ${hbar(quote.requirements.amount)}.`));
    reply.append(
      node(
        "p",
        `ENS-verified payee: ${quote.agent.accountId} · Network: ${quote.requirements.network} · Asset: native HBAR.`,
      ),
    );
    reply.append(
      node("p", `Maximum per brief: ${hbar(config.maxPaymentTinybars)}. No payment has been sent.`),
    );
    if (!config.walletConnectProjectId) {
      reply.append(
        node(
          "p",
          "Browser wallet checkout is not configured. Add the public WALLETCONNECT_PROJECT_ID to enable it; this quote does not start research.",
        ),
      );
      reply.append(node("pre", `To use the existing local CLI: pnpm buy ${prompt.asset}`));
      return;
    }

    const connectButton = node(
      "button",
      "Connect Hedera testnet wallet",
      "button secondary",
    ) as HTMLButtonElement;
    connectButton.type = "button";
    reply.append(connectButton);
    connectButton.addEventListener("click", () => {
      void (async () => {
        connectButton.disabled = true;
        try {
          const { connectWallet } = await loadWalletClient();
          const signers = await connectWallet(config.walletConnectProjectId ?? "");
          const accounts = [...new Set(signers.map((signer) => signer.getAccountId().toString()))];
          if (accounts.length === 0) throw new Error("No Hedera testnet account was connected");
          const accountSelect = node("select") as HTMLSelectElement;
          accountSelect.setAttribute("aria-label", "Choose the paying Hedera testnet account");
          for (const account of accounts) {
            const option = node("option", account) as HTMLOptionElement;
            option.value = account;
            accountSelect.append(option);
          }
          const accountLine = node("p", "Connected wallet account:");
          accountLine.append(accountSelect);
          reply.append(accountLine);
          const payButton = node(
            "button",
            `Confirm and pay ${hbar(quote.requirements.amount)}`,
            "button",
          ) as HTMLButtonElement;
          payButton.type = "button";
          reply.append(payButton);
          payButton.addEventListener("click", () => {
            void (async () => {
              try {
                await payAndResearch(prompt, reply, quote, accountSelect, payButton);
              } catch (error) {
                reply.append(node("p", error instanceof Error ? error.message : "Checkout failed"));
                if (!paymentAttempted) {
                  payButton.disabled = false;
                  connectButton.disabled = false;
                }
              }
            })();
          });
          reply.append(
            node(
              "p",
              `The wallet will be asked to sign one transfer of ${hbar(quote.requirements.amount)} to ${quote.requirements.payTo}. Research begins only after settlement verification.`,
            ),
          );
        } catch (error) {
          reply.append(
            node(
              "p",
              error instanceof Error
                ? error.message
                : "Wallet connection failed. No payment was sent.",
            ),
          );
          connectButton.disabled = false;
        }
      })();
    });
  } catch (error) {
    reply.textContent = `Quote unavailable: ${error instanceof Error ? error.message : "unknown error"}. No payment was sent.`;
  } finally {
    quoteInProgress = false;
    setPromptButtonsDisabled(false);
  }
}

for (const button of promptButtons) {
  button.addEventListener("click", () => {
    const prompt = prompts.find((item) => item.asset === button.dataset.asset);
    if (prompt) void requestQuote(prompt);
  });
}
