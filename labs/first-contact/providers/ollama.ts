import { readLines } from "../sse.ts";
import { post, streamError, type Chunk, type StreamInput } from "./provider.ts";

type OllamaLine = {
  error?: string;
  message?: { content?: string; thinking?: string };
  done?: boolean;
  done_reason?: string;
  prompt_eval_count?: number;
  eval_count?: number;
};

export async function* stream(
  { model, prompt, effort }: StreamInput,
  signal: AbortSignal,
): AsyncIterable<Chunk> {
  const body = await post({
    url: "http://localhost:11434/api/chat",
    body: {
      model,
      messages: [{ role: "user", content: prompt }],
      stream: true,
      // With less than 24 GB of video memory the default is 4096, prompt and reasoning included.
      options: { num_ctx: 8192 },
      ...(effort !== undefined && { think: effort }),
    },
    signal,
    // Ollama sends a message and no code, and messages are never shown.
    errorCode: () => undefined,
  });

  // An estimate: Ollama does not report reasoning tokens, but sends about one per line.
  let reasoningTokens = 0;
  for await (const line of readLines(body)) {
    if (line === "") continue;
    const event = JSON.parse(line) as OllamaLine;
    if (event.error !== undefined) throw streamError(undefined);
    if (event.message?.thinking) reasoningTokens += 1;
    if (event.message?.content) yield { type: "text", text: event.message.content };
    if (event.done) yield* ending(event, reasoningTokens);
  }
}

function* ending(line: OllamaLine, reasoningTokens: number): Iterable<Chunk> {
  const { prompt_eval_count: inputTokens, eval_count: outputTokens, done_reason: reason } = line;
  if (inputTokens !== undefined && outputTokens !== undefined) {
    yield { type: "usage", inputTokens, outputTokens, reasoningTokens };
  }
  if (reason !== undefined) yield { type: "done", stopReason: reason };
}
