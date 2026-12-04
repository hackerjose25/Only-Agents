import Anthropic from "@anthropic-ai/sdk";
import type { MarketSnapshot } from "../market/snapshot.js";

/**
 * The Research Agent's metered inference. Token usage is taken from the
 * provider's own response (`usage`), never estimated. The USD figure is that
 * usage at the published list price below; the provider bills it off-chain to
 * the builder's account, so it is labelled as such and never as an HBAR payment.
 */

export const MODEL = "claude-opus-5-5";

/**
 * List price in micro-USD per token: $4 / $20 per million input / output tokens
 * (Anthropic pricing for Claude Opus 5.5, read 2026-12-04). Integer arithmetic.
 */
export const PRICE_MICRO_USD_PER_TOKEN = { input: 4n, output: 20n } as const;
export const COST_BASIS =
  "provider-reported tokens x Anthropic list price claude-opus-5-5 $4/$20 per MTok (2026-12-04); billed off-chain in USD";

export interface InferenceUsage {
  readonly provider: "anthropic";
  readonly model: string;
  readonly inputTokens: number;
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

export function costMicroUsd(inputTokens: number, outputTokens: number): bigint {
  return (
    BigInt(inputTokens) * PRICE_MICRO_USD_PER_TOKEN.input +
    BigInt(outputTokens) * PRICE_MICRO_USD_PER_TOKEN.output
  );
}

const SYSTEM = `You are the Research Agent of OnlyAgents. You write short market briefs for paying customers.
Use only the JSON market snapshot you are given. Do not invent figures, events, news or causes; if the data cannot answer something, say so.
Write plain text with these sections: Summary, Price and range, Momentum, Liquidity and size, Source agreement, Caveats.
Under 220 words. Quote figures with their units. This is not financial advice; say so once in Caveats.`;

export interface BriefWriter {
  write(snapshot: MarketSnapshot): Promise<BriefText>;
}

export class ClaudeBriefWriter implements BriefWriter {
  constructor(private readonly client: Anthropic) {}

  async write(snapshot: MarketSnapshot): Promise<BriefText> {
    let response: Anthropic.Message;
    try {
      response = await this.client.messages.create({
        model: MODEL,
        max_tokens: 4000,
        output_config: { effort: "low" },
        system: SYSTEM,
        messages: [
          {
            role: "user",
            content: `Market snapshot (JSON, from the Data Agent):\n${JSON.stringify(snapshot)}`,
          },
        ],
      });
    } catch (error) {
      if (error instanceof Anthropic.APIError) {
        throw new InferenceError(`Model provider error ${String(error.status)}`);
      }
      throw new InferenceError("Model provider unreachable");
    }
    const usage: InferenceUsage = {
      provider: "anthropic",
      model: response.model,
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
      providerRequestId: response.id,
      costMicroUsd: costMicroUsd(response.usage.input_tokens, response.usage.output_tokens),
    };
    if (response.stop_reason !== "end_turn") {
      throw new InferenceError(`Model stopped with ${String(response.stop_reason)}`, usage);
    }
    const text = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    if (text === "") throw new InferenceError("Model returned no text", usage);
    return { text, usage };
  }
}
