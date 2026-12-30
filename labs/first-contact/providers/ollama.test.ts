import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Chunk } from "./provider.ts";
import { stream } from "./ollama.ts";

// The documented lines of https://github.com/ollama/ollama/blob/main/docs/api.md, plus the thinking
// line and the done_reason that a reasoning model sends.
const EXAMPLE = `{"model":"llama3.2","created_at":"2023-08-04T08:52:18.385406455-07:00","message":{"role":"assistant","content":"","thinking":"Rayleigh"},"done":false}
{"model":"llama3.2","created_at":"2023-08-04T08:52:19.385406455-07:00","message":{"role":"assistant","content":"The","images":null},"done":false}
{"model":"llama3.2","created_at":"2023-08-04T19:22:45.499127Z","message":{"role":"assistant","content":""},"done_reason":"stop","done":true,"total_duration":4883583458,"load_duration":1334875,"prompt_eval_count":26,"prompt_eval_duration":342546000,"eval_count":282,"eval_duration":4535599000}
`;

const FIRST_TEXT = EXAMPLE.split("\n").slice(0, 2).join("\n");
const BROKEN = `${FIRST_TEXT}
{"error":"an error was encountered while running the model"}
`;

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

function run(effort?: string): AsyncIterable<Chunk> {
  const input = { model: "gpt-oss:20b", prompt: "Hello", ...(effort !== undefined && { effort }) };
  return stream(input, new AbortController().signal);
}

async function collect(chunks: AsyncIterable<Chunk>, into: Chunk[] = []): Promise<Chunk[]> {
  for await (const chunk of chunks) into.push(chunk);
  return into;
}

function sentBody(): unknown {
  return JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string);
}

describe("ollama stream", () => {
  it("normalises the documented example", async () => {
    fetchMock.mockResolvedValue(new Response(EXAMPLE));
    expect(await collect(run())).toEqual([
      { type: "text", text: "The" },
      { type: "usage", inputTokens: 26, outputTokens: 282, reasoningTokens: 1 },
      { type: "done", stopReason: "stop" },
    ]);
  });

  it("stops at an error in the middle of the stream", async () => {
    fetchMock.mockResolvedValue(new Response(BROKEN));
    const received: Chunk[] = [];
    await expect(collect(run(), received)).rejects.toMatchObject({
      failure: { status: "failed", httpStatus: 200, code: "stream_error" },
    });
    expect(received).toEqual([{ type: "text", text: "The" }]);
  });

  it("sends effort as think, and only when it is given", async () => {
    fetchMock.mockImplementation(async () => new Response(EXAMPLE));
    await collect(run("low"));
    expect(sentBody()).toMatchObject({ think: "low" });
    fetchMock.mockClear();
    await collect(run());
    expect(sentBody()).not.toHaveProperty("think");
  });
});
