import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Chunk } from "./provider.ts";
import { stream } from "./anthropic.ts";

// https://platform.claude.com/docs/en/build-with-claude/streaming
const EXAMPLE = `event: message_start
data: {"type": "message_start", "message": {"id": "msg_1nZdL29xx5MUA1yADyHTEsnR8uuvGzszyY", "type": "message", "role": "assistant", "content": [], "model": "claude-opus-5-6", "stop_reason": null, "stop_sequence": null, "usage": {"input_tokens": 25, "output_tokens": 1}}}

event: content_block_start
data: {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}}

event: ping
data: {"type": "ping"}

event: content_block_delta
data: {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": "Hello"}}

event: content_block_delta
data: {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": "!"}}

event: content_block_stop
data: {"type": "content_block_stop", "index": 0}

event: message_delta
data: {"type": "message_delta", "delta": {"stop_reason": "end_turn", "stop_sequence":null}, "usage": {"output_tokens": 15}}

event: message_stop
data: {"type": "message_stop"}

`;

const FIRST_TEXT = EXAMPLE.slice(0, EXAMPLE.indexOf("event: content_block_stop"));
const BROKEN = `${FIRST_TEXT}event: error
data: {"type": "error", "error": {"type": "overloaded_error", "message": "Overloaded"}}

`;

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  fetchMock.mockReset();
});

function run(effort?: string): AsyncIterable<Chunk> {
  const input = {
    model: "claude-haiku-5-5",
    prompt: "Hello",
    ...(effort !== undefined && { effort }),
  };
  return stream(input, new AbortController().signal);
}

async function collect(chunks: AsyncIterable<Chunk>, into: Chunk[] = []): Promise<Chunk[]> {
  for await (const chunk of chunks) into.push(chunk);
  return into;
}

function sentBody(): unknown {
  return JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string);
}

describe("anthropic stream", () => {
  it("normalises the documented example", async () => {
    fetchMock.mockResolvedValue(new Response(EXAMPLE));
    expect(await collect(run())).toEqual([
      { type: "text", text: "Hello" },
      { type: "text", text: "!" },
      { type: "usage", inputTokens: 25, outputTokens: 15, reasoningTokens: 0 },
      { type: "done", stopReason: "end_turn" },
    ]);
  });

  it("reads the thinking tokens of the last message_delta", async () => {
    const usage = '{"output_tokens": 505, "output_tokens_details": {"thinking_tokens": 163}}';
    fetchMock.mockResolvedValue(new Response(EXAMPLE.replace('{"output_tokens": 15}', usage)));
    expect(await collect(run())).toContainEqual({
      type: "usage",
      inputTokens: 25,
      outputTokens: 505,
      reasoningTokens: 163,
    });
  });

  it("stops at an error in the middle of the stream", async () => {
    fetchMock.mockResolvedValue(new Response(BROKEN));
    const received: Chunk[] = [];
    await expect(collect(run(), received)).rejects.toMatchObject({
      failure: { status: "failed", httpStatus: 200, code: "overloaded_error" },
    });
    expect(received).toEqual([
      { type: "text", text: "Hello" },
      { type: "text", text: "!" },
    ]);
  });

  it("sends effort as output_config.effort, and only when it is given", async () => {
    fetchMock.mockImplementation(async () => new Response(EXAMPLE));
    await collect(run("low"));
    expect(sentBody()).toMatchObject({ output_config: { effort: "low" } });
    fetchMock.mockClear();
    await collect(run());
    expect(sentBody()).not.toHaveProperty("output_config");
  });
});
