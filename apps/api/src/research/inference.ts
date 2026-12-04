import { ApiError, FinishReason, ThinkingLevel, type GoogleGenAI } from "@google/genai";
import type { MarketSnapshot } from "../market/snapshot.js";

/**
 * The Research Agent's metered inference (Google Gemini API). Token usage is
 * taken from the provider's own response (`usageMetadata`), never estimated.
 *
 * What the provider actually bills depends on the API key's tier:
 * - `free`: Gemini free tier, "Free of charge" — $0 is billed, so the recorded
 *   cost is 0. Showing list price here would present an estimate as a paid cost.
 * - `paid`: provider-reported tokens at the published paid-tier list price.
 * Either way the cost is off-chain (USD, billed to the builder's Google account)
 * and is never presented as an HBAR payment.
 */

export const MODEL = "gemini-3.5-flash-lite";

export type BillingTier = "free" | "paid";

/**
 * Paid-tier list price in micro-USD per million tokens: $0.30 input, $2.50
 * output (output includes thinking tokens). Read from the official Gemini API
 * pricing page on 2026-12-04. Integer arithmetic only.
 */
export const PRICE_MICRO_USD_PER_MTOK = { input: 300_000n, output: 2_500_000n } as const;

export function costBasis(tier: BillingTier): string {
  return tier === "free"
    ? `Gemini API free tier, ${MODEL}: provider bills $0 (pricing page 2026-12-04); tokens provider-reported`
    : `provider-reported tokens x Gemini paid list price ${MODEL} $0.30/$2.50 per MTok (2026-12-04); billed off-chain in USD`;
}

export interface InferenceUsage {
  readonly provider: "google";
  readonly model: string;
  readonly inputTokens: number;
  /** Visible output plus thinking tokens, both billed as output. */
  readonly outputTokens: number;
  readonly providerRequestId: string;
  readonly costMicroUsd: bigint;
}

export interface BriefText {
  readonly text: string;
  readonly usage: InferenceUsage;
}

export class InferenceError extends Error {
  constructor(
    message: string,
    /** Usage already billed by the provider, if any; it is still a real cost. */
    readonly usage?: InferenceUsage,
  ) {
    super(message);
    this.name = "InferenceError";
  }
}

/** Cost in micro-USD, rounded up to the next micro-USD. */
export function costMicroUsd(tier: BillingTier, inputTokens: number, outputTokens: number): bigint {
  if (tier === "free") return 0n;
  const nanoTotal =
    BigInt(inputTokens) * PRICE_MICRO_USD_PER_MTOK.input +
    BigInt(outputTokens) * PRICE_MICRO_USD_PER_MTOK.output;
  return (nanoTotal + 999_999n) / 1_000_000n;
}

const SYSTEM = `You are the Research Agent of OnlyAgents. You write short market briefs for paying customers.
Use only the JSON market snapshot you are given. Do not invent figures, events, news or causes; if the data cannot answer something, say so.
Write plain text with these sections: Summary, Price and range, Momentum, Liquidity and size, Source agreement, Caveats.
Under 220 words. Quote figures with their units. This is not financial advice; say so once in Caveats.`;

export interface BriefWriter {
  /** How the recorded inference cost was derived; published with the HCS event. */
  readonly costBasis: string;
  write(snapshot: MarketSnapshot): Promise<BriefText>;
}

export class GeminiBriefWriter implements BriefWriter {
  readonly costBasis: string;

  constructor(
    private readonly client: GoogleGenAI,
    private readonly tier: BillingTier,
  ) {
    this.costBasis = costBasis(tier);
  }

  async write(snapshot: MarketSnapshot): Promise<BriefText> {
    let response: Awaited<ReturnType<GoogleGenAI["models"]["generateContent"]>>;
    try {
      response = await this.client.models.generateContent({
        model: MODEL,
        contents: `Market snapshot (JSON, from the Data Agent):\n${JSON.stringify(snapshot)}`,
        config: {
          systemInstruction: SYSTEM,
          maxOutputTokens: 4000,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
    } catch (error) {
      if (error instanceof ApiError) {
        throw new InferenceError(`Model provider error ${String(error.status)}`);
      }
      throw new InferenceError("Model provider unreachable");
    }
    const meta = response.usageMetadata;
    if (meta?.promptTokenCount === undefined) {
      throw new InferenceError("Model provider returned no usage metadata");
    }
    const inputTokens = meta.promptTokenCount + (meta.toolUsePromptTokenCount ?? 0);
    const outputTokens = (meta.candidatesTokenCount ?? 0) + (meta.thoughtsTokenCount ?? 0);
    const usage: InferenceUsage = {
      provider: "google",
      model: response.modelVersion ?? MODEL,
      inputTokens,
      outputTokens,
      providerRequestId: response.responseId ?? "unknown",
      costMicroUsd: costMicroUsd(this.tier, inputTokens, outputTokens),
    };
    const finish = response.candidates?.[0]?.finishReason;
    if (finish !== FinishReason.STOP) {
      throw new InferenceError(`Model stopped with ${String(finish)}`, usage);
    }
    const text = (response.text ?? "").trim();
    if (text === "") throw new InferenceError("Model returned no text", usage);
    return { text, usage };
  }
}
