import { parseSse } from "../sse.ts";
import { post, requireKey, streamError, type Chunk, type StreamInput } from "./provider.ts";

type OpenAiResponse = {
  status: string;
  incomplete_details: { reason: string } | null;
  error: { code: string } | null;
  usage: {
    input_tokens: number;
    output_tokens: number;
    output_tokens_details: { reasoning_tokens: number };
  } | null;
};

type OpenAiEvent =
  | { type: "response.output_text.delta"; delta: string }
  | { type: "response.completed" | "response.incomplete"; response: OpenAiResponse }
  | { type: "response.failed"; response: OpenAiResponse }
  | { type: "error"; code: string | null };

type HttpErrorBody = { error?: { code?: string | null; type?: string } } | undefined;

export async function* stream(
  { model, prompt, effort }: StreamInput,
  signal: AbortSignal,
): AsyncIterable<Chunk> {
  const body = await post({
    url: "https://api.openai.com/v1/responses",
    headers: { authorization: `Bearer ${requireKey("OPENAI_API_KEY")}` },
    body: {
      model,
      input: prompt,
      // Includes the reasoning: a low limit can return no text at all.
      max_output_tokens: 16_000,
      stream: true,
      ...(effort !== undefined && { reasoning: { effort } }),
    },
    signal,
    errorCode: (body) => {
      const error = (body as HttpErrorBody)?.error;
      return error?.code ?? error?.type;
    },
  });

  for await (const { data } of parseSse(body)) {
    const event = JSON.parse(data) as OpenAiEvent;
    if (event.type === "error") throw streamError(event.code);
    if (event.type === "response.failed") throw streamError(event.response.error?.code);
    if (event.type === "response.output_text.delta") yield { type: "text", text: event.delta };
    // A cut answer ends with response.incomplete in place of response.completed.
    if (event.type === "response.completed" || event.type === "response.incomplete") {
      yield* ending(event.response);
    }
  }
}

function* ending({ usage, status, incomplete_details }: OpenAiResponse): Iterable<Chunk> {
  if (usage !== null) {
    yield {
      type: "usage",
      inputTokens: usage.input_tokens,
      outputTokens: usage.output_tokens,
      reasoningTokens: usage.output_tokens_details.reasoning_tokens,
    };
  }
  yield { type: "done", stopReason: incomplete_details?.reason ?? status };
}
