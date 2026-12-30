import { parseSse } from "../sse.ts";
import { post, requireKey, streamError, type Chunk, type StreamInput } from "./provider.ts";

type AnthropicError = { type: string; details?: { error_code?: string } | null };

type AnthropicEvent =
  | { type: "message_start"; message: { usage: { input_tokens: number } } }
  | { type: "content_block_delta"; delta: { type: "text_delta"; text: string } }
  | { type: "content_block_delta"; delta: { type: "thinking_delta" | "signature_delta" } }
  | {
      type: "message_delta";
      delta: { stop_reason: string | null };
      usage: { output_tokens: number; output_tokens_details?: { thinking_tokens: number } };
    }
  | { type: "message_stop" }
  | { type: "error"; error: AnthropicError };

export async function* stream(
  { model, prompt, effort }: StreamInput,
  signal: AbortSignal,
): AsyncIterable<Chunk> {
  const body = await post({
    url: "https://api.anthropic.com/v1/messages",
    headers: {
      "x-api-key": requireKey("ANTHROPIC_API_KEY"),
      "anthropic-version": "2026-10-21",
    },
    body: {
      model,
      // Includes the reasoning: a low limit can return no text at all.
      max_tokens: 16_000,
      messages: [{ role: "user", content: prompt }],
      stream: true,
      ...(effort !== undefined && { output_config: { effort } }),
    },
    signal,
    errorCode: (error) => codeOf((error as { error?: AnthropicError } | undefined)?.error),
  });

  let inputTokens = 0;
  let last: Extract<AnthropicEvent, { type: "message_delta" }> | undefined;
  for await (const { data } of parseSse(body)) {
    const event = JSON.parse(data) as AnthropicEvent;
    if (event.type === "error") throw streamError(codeOf(event.error));
    if (event.type === "message_start") inputTokens = event.message.usage.input_tokens;
    if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
      yield { type: "text", text: event.delta.text };
    }
    // The counts are cumulative, so only the last message_delta matters.
    if (event.type === "message_delta") last = event;
    if (event.type === "message_stop" && last !== undefined) {
      yield {
        type: "usage",
        inputTokens,
        outputTokens: last.usage.output_tokens,
        reasoningTokens: last.usage.output_tokens_details?.thinking_tokens ?? 0,
      };
      if (last.delta.stop_reason !== null) {
        yield { type: "done", stopReason: last.delta.stop_reason };
      }
    }
  }
}

function codeOf(error: AnthropicError | undefined): string | undefined {
  return error?.details?.error_code ?? error?.type;
}
