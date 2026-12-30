import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Chunk } from "./provider.ts";
import { stream } from "./openai.ts";

// https://developers.openai.com/api/reference/resources/responses/methods/create
const EXAMPLE = `event: response.created
data: {"type":"response.created","response":{"id":"resp_67c9fdcecf488190bdd9a0409de3a1ec07b8b0ad4e5eb654","object":"response","access_programs":null,"created_at":1741290958,"status":"in_progress","error":null,"incomplete_details":null,"instructions":"You are a helpful assistant.","max_output_tokens":null,"model":"gpt-6.2-sol","output":[],"parallel_tool_calls":true,"previous_response_id":null,"reasoning":{"effort":null,"summary":null},"store":true,"temperature":1.0,"text":{"format":{"type":"text"}},"tool_choice":"auto","tools":[],"top_p":1.0,"truncation":"disabled","usage":null,"user":null,"metadata":{}},"sequence_number":0}

event: response.in_progress
data: {"type":"response.in_progress","response":{"id":"resp_67c9fdcecf488190bdd9a0409de3a1ec07b8b0ad4e5eb654","object":"response","access_programs":null,"created_at":1741290958,"status":"in_progress","error":null,"incomplete_details":null,"instructions":"You are a helpful assistant.","max_output_tokens":null,"model":"gpt-6.2-sol","output":[],"parallel_tool_calls":true,"previous_response_id":null,"reasoning":{"effort":null,"summary":null},"store":true,"temperature":1.0,"text":{"format":{"type":"text"}},"tool_choice":"auto","tools":[],"top_p":1.0,"truncation":"disabled","usage":null,"user":null,"metadata":{}},"sequence_number":1}

event: response.output_item.added
data: {"type":"response.output_item.added","output_index":0,"item":{"id":"msg_67c9fdcf37fc8190ba82116e33fb28c507b8b0ad4e5eb654","type":"message","status":"in_progress","role":"assistant","content":[]},"sequence_number":2}

event: response.content_part.added
data: {"type":"response.content_part.added","item_id":"msg_67c9fdcf37fc8190ba82116e33fb28c507b8b0ad4e5eb654","output_index":0,"content_index":0,"part":{"type":"output_text","text":"","annotations":[],"logprobs":[]},"sequence_number":3}

event: response.output_text.delta
data: {"type":"response.output_text.delta","item_id":"msg_67c9fdcf37fc8190ba82116e33fb28c507b8b0ad4e5eb654","output_index":0,"content_index":0,"delta":"Hi","sequence_number":4,"logprobs":[]}

: Intermediate response events omitted.

event: response.output_text.done
data: {"type":"response.output_text.done","item_id":"msg_67c9fdcf37fc8190ba82116e33fb28c507b8b0ad4e5eb654","output_index":0,"content_index":0,"text":"Hi there! How can I assist you today?","sequence_number":10,"logprobs":[]}

event: response.content_part.done
data: {"type":"response.content_part.done","item_id":"msg_67c9fdcf37fc8190ba82116e33fb28c507b8b0ad4e5eb654","output_index":0,"content_index":0,"part":{"type":"output_text","text":"Hi there! How can I assist you today?","annotations":[],"logprobs":[]},"sequence_number":11}

event: response.output_item.done
data: {"type":"response.output_item.done","output_index":0,"item":{"id":"msg_67c9fdcf37fc8190ba82116e33fb28c507b8b0ad4e5eb654","type":"message","status":"completed","role":"assistant","content":[{"type":"output_text","text":"Hi there! How can I assist you today?","annotations":[],"logprobs":[]}]},"sequence_number":12}

event: response.completed
data: {"type":"response.completed","response":{"id":"resp_67c9fdcecf488190bdd9a0409de3a1ec07b8b0ad4e5eb654","object":"response","access_programs":null,"created_at":1741290958,"status":"completed","error":null,"incomplete_details":null,"instructions":"You are a helpful assistant.","max_output_tokens":null,"model":"gpt-6.2-sol","output":[{"id":"msg_67c9fdcf37fc8190ba82116e33fb28c507b8b0ad4e5eb654","type":"message","status":"completed","role":"assistant","content":[{"type":"output_text","text":"Hi there! How can I assist you today?","annotations":[],"logprobs":[]}]}],"parallel_tool_calls":true,"previous_response_id":null,"reasoning":{"effort":null,"summary":null},"store":true,"temperature":1.0,"text":{"format":{"type":"text"}},"tool_choice":"auto","tools":[],"top_p":1.0,"truncation":"disabled","usage":{"input_tokens":37,"output_tokens":11,"output_tokens_details":{"reasoning_tokens":0},"total_tokens":48,"input_tokens_details":{"cached_tokens":0,"cache_write_tokens":0}},"user":null,"metadata":{}},"sequence_number":13}

`;

const FIRST_TEXT = EXAMPLE.slice(0, EXAMPLE.indexOf("event: response.output_text.done"));
const BROKEN = `${FIRST_TEXT}event: error
data: {"type":"error","code":"ERR_SOMETHING","message":"Something went wrong","param":null,"sequence_number":1}

`;

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubEnv("OPENAI_API_KEY", "test-key");
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  fetchMock.mockReset();
});

function run(effort?: string): AsyncIterable<Chunk> {
  const input = { model: "gpt-6-luna", prompt: "Hello", ...(effort !== undefined && { effort }) };
  return stream(input, new AbortController().signal);
}

async function collect(chunks: AsyncIterable<Chunk>, into: Chunk[] = []): Promise<Chunk[]> {
  for await (const chunk of chunks) into.push(chunk);
  return into;
}

function sentBody(): unknown {
  return JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string);
}

describe("openai stream", () => {
  it("normalises the documented example", async () => {
    fetchMock.mockResolvedValue(new Response(EXAMPLE));
    expect(await collect(run())).toEqual([
      { type: "text", text: "Hi" },
      { type: "usage", inputTokens: 37, outputTokens: 11, reasoningTokens: 0 },
      { type: "done", stopReason: "completed" },
    ]);
  });

  it("stops at an error in the middle of the stream", async () => {
    fetchMock.mockResolvedValue(new Response(BROKEN));
    const received: Chunk[] = [];
    await expect(collect(run(), received)).rejects.toMatchObject({
      failure: { status: "failed", httpStatus: 200, code: "ERR_SOMETHING" },
    });
    expect(received).toEqual([{ type: "text", text: "Hi" }]);
  });

  it("reads usage and reason of a cut answer from response.incomplete", async () => {
    const cut = EXAMPLE.replaceAll("response.completed", "response.incomplete")
      .replaceAll('"status":"completed"', '"status":"incomplete"')
      .replaceAll(
        '"incomplete_details":null',
        '"incomplete_details":{"reason":"max_output_tokens"}',
      );
    fetchMock.mockResolvedValue(new Response(cut));
    expect(await collect(run())).toEqual([
      { type: "text", text: "Hi" },
      { type: "usage", inputTokens: 37, outputTokens: 11, reasoningTokens: 0 },
      { type: "done", stopReason: "max_output_tokens" },
    ]);
  });

  it("stops at response.failed with its code", async () => {
    const failed =
      'data: {"type":"response.failed","response":{"status":"failed","error":{"code":"server_error","message":"The model failed to generate a response."}}}\n\n';
    fetchMock.mockResolvedValue(new Response(failed));
    await expect(collect(run())).rejects.toMatchObject({
      failure: { status: "failed", httpStatus: 200, code: "server_error" },
    });
  });

  it("sends effort as reasoning.effort, and only when it is given", async () => {
    fetchMock.mockImplementation(async () => new Response(EXAMPLE));
    await collect(run("low"));
    expect(sentBody()).toMatchObject({ reasoning: { effort: "low" } });
    fetchMock.mockClear();
    await collect(run());
    expect(sentBody()).not.toHaveProperty("reasoning");
  });
});
