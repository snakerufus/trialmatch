import prices from "./prices.json" with { type: "json" };
import { CallError, type Chunk } from "./providers/provider.ts";

type Tokens = { inputTokens: number; outputTokens: number };
type Price = { inputPerMTok: number; outputPerMTok: number };

export type Measurement = {
  /** Time to the first visible text, null when the answer has none. */
  ttftMs: number | null;
  totalMs: number;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  costUsd: number;
  stopReason: string;
  text: string;
};

/** modelKey is "provider:model", as in prices.json. */
export function costUsd(modelKey: string, { inputTokens, outputTokens }: Tokens): number {
  const { inputPerMTok, outputPerMTok } = priceOf(modelKey);
  // Every provider counts the reasoning inside the output tokens.
  return (inputTokens * inputPerMTok + outputTokens * outputPerMTok) / 1_000_000;
}

export async function measure(
  modelKey: string,
  chunks: AsyncIterable<Chunk>,
): Promise<Measurement> {
  // Before the first chunk is asked for, so that an unknown model costs nothing.
  priceOf(modelKey);

  const start = performance.now();
  let ttftMs: number | null = null;
  let text = "";
  let usage: Extract<Chunk, { type: "usage" }> | undefined;
  let stopReason: string | undefined;
  for await (const chunk of chunks) {
    if (chunk.type === "text") {
      if (chunk.text !== "") ttftMs ??= performance.now() - start;
      text += chunk.text;
    }
    if (chunk.type === "usage") usage = chunk;
    if (chunk.type === "done") stopReason = chunk.stopReason;
  }
  const totalMs = performance.now() - start;

  if (usage === undefined || stopReason === undefined) {
    throw new CallError({ status: "failed", code: "incomplete_stream" });
  }
  const { inputTokens, outputTokens, reasoningTokens } = usage;
  return {
    ttftMs,
    totalMs,
    inputTokens,
    outputTokens,
    reasoningTokens,
    costUsd: costUsd(modelKey, usage),
    stopReason,
    text,
  };
}

function priceOf(modelKey: string): Price {
  const price = (prices.models as Record<string, Price>)[modelKey];
  if (price === undefined) throw new CallError({ status: "failed", code: "unknown_model" });
  return price;
}
