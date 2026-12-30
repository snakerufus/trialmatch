import { generateText, Output } from "ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { ModelRef } from "./core/model-ref.js";
import { normaliseUsage } from "./core/usage.js";
import { createModels, type Model } from "./providers.js";

const ANTHROPIC: ModelRef = "anthropic:claude-haiku-5-5";
const OPENAI: ModelRef = "openai:gpt-6-luna";
const OLLAMA: ModelRef = "ollama:gpt-oss:20b";

const OLLAMA_ANSWER = {
  id: "chatcmpl-1",
  object: "chat.completion",
  created: 1798650000,
  model: "gpt-oss:20b",
  choices: [
    {
      index: 0,
      message: { role: "assistant", content: '{"city":"Rome"}' },
      finish_reason: "stop",
    },
  ],
  usage: { prompt_tokens: 40, completion_tokens: 8, total_tokens: 48 },
};

const DESCRIPTION = "The capital, in English";
const citySchema = z.object({ city: z.string().describe(DESCRIPTION) });

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockImplementation(async () => Response.json(OLLAMA_ANSWER));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  fetchMock.mockReset();
});

function modelOf(ref: ModelRef, options: { ollamaBaseUrl?: string } = {}): Model {
  const keys = { anthropicApiKey: "test-key", openaiApiKey: "test-key" };
  const model = createModels({ modelRefs: [ref], ...keys, ...options }).get(ref);
  if (model === undefined) throw new Error(`${ref} is not in the map`);
  return model;
}

function sentUrl(): string {
  return fetchMock.mock.calls[0]?.[0] as string;
}

function sentBody() {
  return JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string);
}

describe("createModels", () => {
  const modelRefs = [ANTHROPIC, OPENAI, OLLAMA];

  it.each([
    {
      name: "holds every model when both keys are set",
      keys: { anthropicApiKey: "a", openaiApiKey: "b" },
      expected: modelRefs,
    },
    { name: "leaves out the models with a missing key", keys: {}, expected: [OLLAMA] },
    {
      name: "leaves out the models with an empty key",
      keys: { anthropicApiKey: "", openaiApiKey: "" },
      expected: [OLLAMA],
    },
    {
      name: "leaves out only the provider without a key",
      keys: { openaiApiKey: "b" },
      expected: [OPENAI, OLLAMA],
    },
  ])("$name", ({ keys, expected }) => {
    vi.stubEnv("ANTHROPIC_API_KEY", "from-environment");
    vi.stubEnv("OPENAI_API_KEY", "from-environment");
    expect([...createModels({ modelRefs, ...keys }).keys()]).toEqual(expected);
  });
});

describe("the base URL", () => {
  it.each([
    { ref: ANTHROPIC, expected: "https://api.anthropic.com/v1/messages" },
    { ref: OPENAI, expected: "https://api.openai.com/v1/responses" },
  ])("of $ref does not come from the environment", async ({ ref, expected }) => {
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://example.com/v1");
    vi.stubEnv("OPENAI_BASE_URL", "https://example.com/v1");
    fetchMock.mockImplementation(async () => new Response("{}", { status: 400 }));
    await expect(
      generateText({ model: modelOf(ref), prompt: "Hi", maxRetries: 0 }),
    ).rejects.toThrow();
    expect(sentUrl()).toBe(expected);
  });

  it.each([
    { name: "is local by default", options: {}, host: "http://localhost:11434" },
    { name: "is local when empty", options: { ollamaBaseUrl: "" }, host: "http://localhost:11434" },
    {
      name: "can be replaced",
      options: { ollamaBaseUrl: "http://gpu:11434/v1" },
      host: "http://gpu:11434",
    },
  ])("of Ollama $name", async ({ options, host }) => {
    await generateText({ model: modelOf(OLLAMA, options), prompt: "Hi" });
    expect(sentUrl()).toBe(`${host}/v1/chat/completions`);
  });
});

describe("a request to Ollama", () => {
  it("holds the schema twice: in response_format and in a message", async () => {
    const { output } = await generateText({
      model: modelOf(OLLAMA),
      instructions: "Answer the question.",
      prompt: "What is the capital of Italy?",
      output: Output.object({ schema: citySchema }),
    });

    const { response_format, messages } = sentBody();
    const { schema } = response_format.json_schema;
    expect(schema.properties.city.description).toBe(DESCRIPTION);
    expect(messages).toEqual([
      { role: "system", content: expect.stringContaining(JSON.stringify(schema)) },
      { role: "system", content: "Answer the question." },
      { role: "user", content: "What is the capital of Italy?" },
    ]);
    expect(output).toEqual({ city: "Rome" });
  });

  it("has no added message without a schema", async () => {
    await generateText({ model: modelOf(OLLAMA), prompt: "Hi" });
    expect(sentBody().messages).toEqual([{ role: "user", content: "Hi" }]);
  });

  it("returns a usage that normaliseUsage can read", async () => {
    const { usage } = await generateText({ model: modelOf(OLLAMA), prompt: "Hi" });
    expect(normaliseUsage(usage)).toEqual({
      inputTokens: 40,
      outputTokens: 8,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
    });
  });
});
