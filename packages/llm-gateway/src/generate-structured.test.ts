import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { generateStructured } from "./generate-structured.js";

type Answer = Awaited<ReturnType<MockLanguageModelV4["doGenerate"]>>;
type FinishReason = Answer["finishReason"]["unified"];

const request = {
  system: "Answer the question.",
  prompt: "What is the capital of Italy?",
  schema: z.object({ city: z.string() }),
};

const options = { effort: "medium", timeoutMs: 60_000 } as const;

const VALID = '{"city":"Rome"}';
const INVALID = '{"city":42}';

const ONE_CALL = {
  inputTokens: 100,
  outputTokens: 50,
  cacheReadTokens: 60,
  cacheWriteTokens: 30,
  reasoningTokens: 20,
};
const TWO_CALLS = {
  inputTokens: 200,
  outputTokens: 100,
  cacheReadTokens: 120,
  cacheWriteTokens: 60,
  reasoningTokens: 40,
};

function answer(text: string, finishReason: FinishReason = "stop"): Answer {
  return {
    content: text === "" ? [] : [{ type: "text", text }],
    finishReason: { unified: finishReason, raw: finishReason },
    usage: {
      inputTokens: { total: 100, noCache: 10, cacheRead: 60, cacheWrite: 30 },
      outputTokens: { total: 50, text: 30, reasoning: 20 },
    },
    warnings: [],
  };
}

type ErrorDetails = Partial<ConstructorParameters<typeof APICallError>[0]>;

function apiError(statusCode?: number, details: ErrorDetails = {}): APICallError {
  const call = { message: "The call failed", url: "http://test", requestBodyValues: {} };
  return new APICallError({ ...call, ...(statusCode !== undefined && { statusCode }), ...details });
}

/** Gives one reply per call, in order. An error is thrown. */
function modelWith(...replies: (Answer | Error)[]): MockLanguageModelV4 {
  const remaining = [...replies];
  return new MockLanguageModelV4({
    doGenerate: async () => {
      const reply = remaining.shift();
      if (reply === undefined) throw new Error("The test expects no other call");
      if (reply instanceof Error) throw reply;
      return reply;
    },
  });
}

function sentPrompt(model: MockLanguageModelV4, call: number): string {
  const message = model.doGenerateCalls[call]?.prompt.find(({ role }) => role === "user");
  const part = message?.content[0];
  if (typeof part !== "object" || part.type !== "text") throw new Error("No user text was sent");
  return part.text;
}

describe("a valid answer", () => {
  it("is returned after one call", async () => {
    const model = modelWith(answer(VALID));
    expect(await generateStructured(model, request, options)).toEqual({
      ok: true,
      value: { output: { city: "Rome" }, usage: ONE_CALL, attempts: 1 },
    });
    expect(model.doGenerateCalls).toHaveLength(1);
  });

  it("comes from a request with the system text, a time limit and no sampling", async () => {
    const model = modelWith(answer(VALID));
    await generateStructured(model, request, options);
    const call = model.doGenerateCalls[0];
    expect(call?.prompt[0]).toMatchObject({ role: "system", content: request.system });
    expect(sentPrompt(model, 0)).toBe(request.prompt);
    expect(call?.abortSignal).toBeInstanceOf(AbortSignal);
    expect(call?.temperature).toBeUndefined();
    expect(call?.topP).toBeUndefined();
    expect(call?.topK).toBeUndefined();
  });
});

describe("the effort", () => {
  it.each([
    { effort: "none", providerOptions: { openai: { reasoningSummary: null } } },
    {
      effort: "medium",
      providerOptions: { openai: { reasoningSummary: null }, anthropic: { effort: "medium" } },
    },
  ] as const)("$effort is sent without asking for a summary", async (expected) => {
    const model = modelWith(answer(VALID));
    await generateStructured(model, request, { ...options, effort: expected.effort });
    const call = model.doGenerateCalls[0];
    expect(call?.reasoning).toBe(expected.effort);
    expect(call?.providerOptions).toEqual(expected.providerOptions);
  });
});

describe("an invalid answer", () => {
  it.each([
    { name: "does not match the schema", first: answer(INVALID) },
    { name: "is not JSON", first: answer("Rome") },
    { name: "was cut, even if it parses", first: answer(VALID, "length") },
    { name: "was cut before any text", first: answer("", "length") },
  ])("is repaired with a second call when it $name", async ({ first }) => {
    const model = modelWith(first, answer(VALID));
    expect(await generateStructured(model, request, options)).toEqual({
      ok: true,
      value: { output: { city: "Rome" }, usage: TWO_CALLS, attempts: 2 },
    });
    expect(model.doGenerateCalls).toHaveLength(2);
  });

  it("is an error when the repair is invalid too, with no third call", async () => {
    const model = modelWith(answer(INVALID), answer(INVALID));
    expect(await generateStructured(model, request, options)).toEqual({
      ok: false,
      error: {
        kind: "invalid_output",
        message: expect.stringContaining("expected string, received number"),
        attempts: 2,
        usage: TWO_CALLS,
      },
    });
    expect(model.doGenerateCalls).toHaveLength(2);
  });
});

describe("the repair prompt", () => {
  it("holds the first prompt, the invalid answer and the validation message", async () => {
    const model = modelWith(answer(INVALID), answer(VALID));
    await generateStructured(model, request, options);
    const prompt = sentPrompt(model, 1);
    expect(prompt).toContain(request.prompt);
    expect(prompt).toContain(`Previous answer:\n${INVALID}\n`);
    expect(prompt).toContain("expected string, received number");
  });

  it("says why there is no answer to correct", async () => {
    const model = modelWith(answer("", "length"), answer(VALID));
    await generateStructured(model, request, options);
    const prompt = sentPrompt(model, 1);
    expect(prompt).toContain("Previous answer:\n(empty)\n");
    expect(prompt).toContain("Finish reason: length");
  });
});

describe("a provider error", () => {
  it.each([
    { name: "with its status", error: apiError(529), status: 529 },
    { name: "without a status for a network error", error: apiError(), status: undefined },
  ])("is returned $name, after one call", async ({ error, status }) => {
    const model = modelWith(error);
    expect(await generateStructured(model, request, options)).toEqual({
      ok: false,
      error: { kind: "provider", status, message: "The call failed" },
    });
    expect(model.doGenerateCalls).toHaveLength(1);
  });

  it("in the repair keeps the usage of the first call", async () => {
    const model = modelWith(answer(INVALID), apiError(529));
    expect(await generateStructured(model, request, options)).toEqual({
      ok: false,
      error: { kind: "provider", status: 529, message: "The call failed", usage: ONE_CALL },
    });
    expect(model.doGenerateCalls).toHaveLength(2);
  });
});

describe("the code of a provider error", () => {
  it.each([
    {
      name: "is the code",
      error: { code: "a", details: { error_code: "b" }, type: "c" },
      code: "a",
    },
    { name: "is in the details", error: { details: { error_code: "b" }, type: "c" }, code: "b" },
    { name: "is the type when the code is null", error: { code: null, type: "c" }, code: "c" },
    { name: "is the type when the code is a number", error: { code: 42, type: "c" }, code: "c" },
    { name: "is absent without any of them", error: {}, code: undefined },
  ])("$name", async ({ error, code }) => {
    const model = modelWith(apiError(429, { data: { error } }));
    expect(await generateStructured(model, request, options)).toEqual({
      ok: false,
      error: { kind: "provider", status: 429, message: "The call failed", code },
    });
  });
});

describe("the headers of a provider error", () => {
  it.each<{ name: string; headers: Record<string, string>; expected: object }>([
    {
      name: "give the wait in milliseconds first",
      headers: { "retry-after-ms": "1500", "retry-after": "2" },
      expected: { retryAfterMs: 1500 },
    },
    {
      name: "give the wait in seconds",
      headers: { "retry-after": "2" },
      expected: { retryAfterMs: 2000 },
    },
    {
      name: "give the seconds when the milliseconds are not a number",
      headers: { "retry-after-ms": "soon", "retry-after": "2" },
      expected: { retryAfterMs: 2000 },
    },
    {
      name: "give no wait when it is a date",
      headers: { "retry-after": "Thu, 31 Dec 2026 10:00:00 GMT" },
      expected: {},
    },
    {
      name: "can say not to retry",
      headers: { "x-should-retry": "false" },
      expected: { doNotRetry: true },
    },
    {
      name: "change nothing when they say to retry",
      headers: { "x-should-retry": "true" },
      expected: {},
    },
  ])("$name", async ({ headers, expected }) => {
    const model = modelWith(apiError(429, { responseHeaders: headers }));
    expect(await generateStructured(model, request, options)).toEqual({
      ok: false,
      error: { kind: "provider", status: 429, message: "The call failed", ...expected },
    });
  });
});

describe("a timeout", () => {
  const timeout = new DOMException("The operation timed out", "TimeoutError");

  it("is its own kind, after one call", async () => {
    const model = modelWith(timeout);
    expect(await generateStructured(model, request, options)).toEqual({
      ok: false,
      error: { kind: "timeout" },
    });
    expect(model.doGenerateCalls).toHaveLength(1);
  });

  it("in the repair keeps the usage of the first call", async () => {
    const model = modelWith(answer(INVALID), timeout);
    expect(await generateStructured(model, request, options)).toEqual({
      ok: false,
      error: { kind: "timeout", usage: ONE_CALL },
    });
  });
});

describe("a refusal", () => {
  it.each([
    { name: "with text", refusal: answer("I cannot help.", "content-filter") },
    { name: "with text that parses", refusal: answer(VALID, "content-filter") },
    { name: "without text", refusal: answer("", "content-filter") },
  ])("$name is not repaired", async ({ refusal }) => {
    const model = modelWith(refusal);
    expect(await generateStructured(model, request, options)).toEqual({
      ok: false,
      error: { kind: "refused", usage: ONE_CALL },
    });
    expect(model.doGenerateCalls).toHaveLength(1);
  });

  it("of the repair has the usage of both calls", async () => {
    const model = modelWith(answer(INVALID), answer("", "content-filter"));
    expect(await generateStructured(model, request, options)).toEqual({
      ok: false,
      error: { kind: "refused", usage: TWO_CALLS },
    });
  });
});

describe("any other error", () => {
  it("is thrown again", async () => {
    const bug = new TypeError("x is not a function");
    await expect(generateStructured(modelWith(bug), request, options)).rejects.toBe(bug);
  });
});
