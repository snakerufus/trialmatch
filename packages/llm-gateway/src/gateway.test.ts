import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { ModelRef } from "./core/model-ref.js";
import { DEFAULT_POLICY } from "./core/policy.js";
import type { RouteEntry } from "./core/routes.js";
import { createGateway } from "./gateway.js";

type CallOptions = Parameters<MockLanguageModelV4["doGenerate"]>[0];
type Answer = Awaited<ReturnType<MockLanguageModelV4["doGenerate"]>>;
type Reply = Answer | Error | ((options: CallOptions) => Promise<Answer>);

const HAIKU: ModelRef = "anthropic:claude-haiku-5-5";
const LUNA: ModelRef = "openai:gpt-6-luna";
const OSS: ModelRef = "ollama:gpt-oss:20b";

const CALL_MS = 100;
/** Half of the 500 ms of the first backoff, with a random of 0.5. */
const FIRST_WAIT_MS = 250;
const SECOND_WAIT_MS = 500;

const ROME = { city: "Rome" };
const USAGE = {
  inputTokens: 100,
  outputTokens: 50,
  cacheReadTokens: 60,
  cacheWriteTokens: 30,
  reasoningTokens: 20,
};
const TWICE_USAGE = {
  inputTokens: 200,
  outputTokens: 100,
  cacheReadTokens: 120,
  cacheWriteTokens: 60,
  reasoningTokens: 40,
};

const VALID = answer(JSON.stringify(ROME));
const INVALID = answer('{"city":42}');
const REFUSAL = answer("", "content-filter");

function answer(text: string, finishReason: "stop" | "content-filter" = "stop"): Answer {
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

function apiError(details: ErrorDetails = {}): APICallError {
  const call = { message: "The call failed", url: "http://test", requestBodyValues: {} };
  return new APICallError({ ...call, ...details });
}

/** Answers only when its signal aborts, as fetch does. */
function slow({ abortSignal }: CallOptions): Promise<Answer> {
  return new Promise((_, reject) => {
    // On a busy machine the limit can pass before this line.
    if (abortSignal?.aborted) reject(abortSignal.reason);
    abortSignal?.addEventListener("abort", () => reject(abortSignal.reason));
  });
}

type Setup = {
  /** The replies of each model, one per call. The order of the models is the route. */
  replies: Partial<Record<ModelRef, Reply[]>>;
  timeoutMs?: number;
  /** In the route, but not in the map. */
  withoutKey?: ModelRef;
  onSleep?: () => void;
};

/** A gateway on mock models, with a clock that moves only for a call or a sleep. */
function setUp({ replies, timeoutMs = 60_000, withoutKey, onSleep }: Setup) {
  let time = 0;
  const sleeps: number[] = [];
  const models = new Map<ModelRef, MockLanguageModelV4>();
  const refs = Object.keys(replies) as ModelRef[];
  for (const ref of refs) {
    const remaining = [...(replies[ref] ?? [])];
    const doGenerate = async (options: CallOptions): Promise<Answer> => {
      time += CALL_MS;
      const reply = remaining.shift();
      if (reply === undefined) throw new Error("The test expects no other call");
      if (reply instanceof Error) throw reply;
      return typeof reply === "function" ? reply(options) : reply;
    };
    if (ref !== withoutKey) models.set(ref, new MockLanguageModelV4({ doGenerate }));
  }

  const entries = refs.map((model): RouteEntry => ({ model, effort: "medium", timeoutMs }));
  const { generate } = createGateway({
    models,
    routes: { capital: entries },
    policy: DEFAULT_POLICY,
    clock: { now: () => time },
    random: () => 0.5,
    sleep: async (ms) => {
      sleeps.push(ms);
      time += ms;
      onSleep?.();
    },
  });
  const callsTo = (ref: ModelRef) => models.get(ref)?.doGenerateCalls ?? [];
  return { generate, sleeps, callsTo };
}

const request = {
  task: "capital",
  requestId: "request-1",
  system: "Answer the question.",
  prompt: "What is the capital of Italy?",
  schema: z.object({ city: z.string() }),
};

const common = { effort: "medium", repaired: false, latencyMs: CALL_MS };
const okAttempt = { ...common, outcome: "ok", usage: USAGE };

describe("a retry", () => {
  it("answers with the same model after two 429", async () => {
    const limited = apiError({ statusCode: 429 });
    const { generate, sleeps, callsTo } = setUp({
      replies: { [HAIKU]: [limited, limited, VALID], [LUNA]: [] },
    });
    const failed = { ...common, model: HAIKU, outcome: "rate_limited", status: 429 };
    expect(await generate(request)).toEqual({
      ok: true,
      value: {
        output: ROME,
        model: HAIKU,
        attempts: [failed, failed, { ...okAttempt, model: HAIKU }],
      },
    });
    expect(sleeps).toEqual([FIRST_WAIT_MS, SECOND_WAIT_MS]);
    expect(callsTo(LUNA)).toHaveLength(0);
  });

  it("gives way to the next model after two 503", async () => {
    const overloaded = apiError({ statusCode: 503 });
    const { generate, sleeps } = setUp({
      replies: { [HAIKU]: [overloaded, overloaded], [LUNA]: [VALID] },
    });
    const failed = { ...common, model: HAIKU, outcome: "overloaded", status: 503 };
    expect(await generate(request)).toEqual({
      ok: true,
      value: {
        output: ROME,
        model: LUNA,
        attempts: [failed, failed, { ...okAttempt, model: LUNA }],
      },
    });
    expect(sleeps).toEqual([FIRST_WAIT_MS]);
  });

  it.each([
    { name: "a network error", error: apiError(), status: undefined },
    { name: "a 200 with a broken body", error: apiError({ statusCode: 200 }), status: 200 },
  ])("follows $name once", async ({ error, status }) => {
    const { generate, sleeps } = setUp({ replies: { [HAIKU]: [error, error], [LUNA]: [VALID] } });
    const failed = { ...common, model: HAIKU, outcome: "network", status };
    expect(await generate(request)).toMatchObject({
      ok: true,
      value: { model: LUNA, attempts: [failed, failed, { outcome: "ok" }] },
    });
    expect(sleeps).toEqual([FIRST_WAIT_MS]);
  });

  it("waits for the time that the provider asks", async () => {
    const error = apiError({ statusCode: 429, responseHeaders: { "retry-after": "3" } });
    const { generate, sleeps } = setUp({ replies: { [HAIKU]: [error, VALID] } });
    expect(await generate(request)).toMatchObject({ ok: true, value: { model: HAIKU } });
    expect(sleeps).toEqual([3000]);
  });

  it.each([
    { name: "asks for a minute", responseHeaders: { "retry-after": "60" } },
    { name: "says not to retry", responseHeaders: { "x-should-retry": "false" } },
  ])("does not happen when the provider $name", async ({ responseHeaders }) => {
    const error = apiError({ statusCode: 429, responseHeaders });
    const { generate, sleeps, callsTo } = setUp({
      replies: { [HAIKU]: [error], [LUNA]: [VALID] },
    });
    expect(await generate(request)).toMatchObject({ ok: true, value: { model: LUNA } });
    expect(callsTo(HAIKU)).toHaveLength(1);
    expect(sleeps).toEqual([]);
  });
});

describe("a fallback after one call, with no sleep", () => {
  it.each<{ name: string; reply: Reply; failed: object }>([
    { name: "a refusal", reply: REFUSAL, failed: { outcome: "refused", usage: USAGE } },
    {
      name: "a 401",
      reply: apiError({ statusCode: 401 }),
      failed: { outcome: "auth", status: 401 },
    },
    {
      name: "a 404",
      reply: apiError({ statusCode: 404 }),
      failed: { outcome: "not_found", status: 404 },
    },
    {
      name: "the own limit of Anthropic, a 400 known by its message",
      reply: apiError({
        statusCode: 400,
        message: "You have reached your specified API usage limits.",
        data: { type: "error", error: { type: "invalid_request_error" } },
      }),
      failed: { outcome: "spend_limit", status: 400, code: "invalid_request_error" },
    },
    {
      name: "the spend limit of Anthropic, a 429 known by its code",
      reply: apiError({
        statusCode: 429,
        data: {
          type: "error",
          error: {
            type: "rate_limit_error",
            details: { error_code: "enforced_spend_limit_reached" },
          },
        },
      }),
      failed: { outcome: "spend_limit", status: 429, code: "enforced_spend_limit_reached" },
    },
    {
      name: "a billing error of Anthropic, a 402 known by its type",
      reply: apiError({
        statusCode: 402,
        data: { type: "error", error: { type: "billing_error" } },
      }),
      failed: { outcome: "spend_limit", status: 402, code: "billing_error" },
    },
    {
      name: "the spend limit of OpenAI, a 429 known by its code",
      reply: apiError({
        statusCode: 429,
        data: { error: { type: "insufficient_quota", code: "credit_balance_exhausted" } },
      }),
      failed: { outcome: "spend_limit", status: 429, code: "credit_balance_exhausted" },
    },
  ])("follows $name", async ({ reply, failed }) => {
    const { generate, sleeps } = setUp({ replies: { [HAIKU]: [reply], [LUNA]: [VALID] } });
    expect(await generate(request)).toEqual({
      ok: true,
      value: {
        output: ROME,
        model: LUNA,
        attempts: [
          { ...common, model: HAIKU, ...failed },
          { ...okAttempt, model: LUNA },
        ],
      },
    });
    expect(sleeps).toEqual([]);
  });
});

describe("a 400", () => {
  it("stops with no other model called, and keeps the message", async () => {
    const error = apiError({ statusCode: 400, message: "The schema is not valid" });
    const { generate, callsTo } = setUp({ replies: { [HAIKU]: [error], [LUNA]: [VALID] } });
    expect(await generate(request)).toEqual({
      ok: false,
      error: {
        kind: "bad_request",
        message: "The schema is not valid",
        attempts: [{ ...common, model: HAIKU, outcome: "bad_request", status: 400 }],
      },
    });
    expect(callsTo(LUNA)).toHaveLength(0);
  });
});

describe("the time limit of an attempt", () => {
  it("leads to the next model without a retry", async () => {
    const { generate, sleeps } = setUp({
      replies: { [HAIKU]: [slow], [LUNA]: [VALID] },
      timeoutMs: 10,
    });
    expect(await generate(request)).toMatchObject({
      ok: true,
      value: {
        model: LUNA,
        attempts: [{ model: HAIKU, outcome: "attempt_timeout" }, { outcome: "ok" }],
      },
    });
    expect(sleeps).toEqual([]);
  });

  it("is shared by the answer and its repair", async () => {
    const { generate, callsTo } = setUp({ replies: { [HAIKU]: [INVALID, VALID] } });
    await generate(request);
    const [first, repair] = callsTo(HAIKU);
    expect(first?.abortSignal).toBeInstanceOf(AbortSignal);
    expect(repair?.abortSignal).toBe(first?.abortSignal);
  });
});

describe("an invalid answer", () => {
  it("that is repaired is one attempt", async () => {
    const { generate } = setUp({ replies: { [HAIKU]: [INVALID, VALID] } });
    const attempt = { ...okAttempt, repaired: true, latencyMs: 2 * CALL_MS, usage: TWICE_USAGE };
    expect(await generate(request)).toEqual({
      ok: true,
      value: { output: ROME, model: HAIKU, attempts: [{ ...attempt, model: HAIKU }] },
    });
  });

  it("twice leads to the next model, and keeps its usage", async () => {
    const { generate, sleeps } = setUp({
      replies: { [HAIKU]: [INVALID, INVALID], [LUNA]: [VALID] },
    });
    expect(await generate(request)).toMatchObject({
      ok: true,
      value: {
        model: LUNA,
        attempts: [
          { model: HAIKU, outcome: "invalid_output", repaired: false, usage: TWICE_USAGE },
          { model: LUNA, outcome: "ok" },
        ],
      },
    });
    expect(sleeps).toEqual([]);
  });
});

describe("a route", () => {
  it("whose models all fail returns every attempt", async () => {
    const error = apiError({ statusCode: 401 });
    const { generate } = setUp({ replies: { [HAIKU]: [error], [LUNA]: [error], [OSS]: [error] } });
    const failed = { ...common, outcome: "auth", status: 401 };
    expect(await generate(request)).toEqual({
      ok: false,
      error: {
        kind: "all_failed",
        attempts: [HAIKU, LUNA, OSS].map((model) => ({ ...failed, model })),
      },
    });
  });

  it("skips a model with no key, with no attempt", async () => {
    const { generate } = setUp({
      replies: { [HAIKU]: [], [LUNA]: [VALID] },
      withoutKey: HAIKU,
    });
    expect(await generate(request)).toEqual({
      ok: true,
      value: { output: ROME, model: LUNA, attempts: [{ ...okAttempt, model: LUNA }] },
    });
  });

  it("with no model left fails with no attempt", async () => {
    const { generate } = setUp({ replies: { [HAIKU]: [] }, withoutKey: HAIKU });
    expect(await generate(request)).toEqual({
      ok: false,
      error: { kind: "all_failed", attempts: [] },
    });
  });

  it("must exist for the task", async () => {
    const { generate } = setUp({ replies: { [HAIKU]: [] } });
    expect(await generate({ ...request, task: "missing" })).toEqual({
      ok: false,
      error: { kind: "unknown_task", attempts: [] },
    });
  });
});

describe("the deadline", () => {
  it("returns at once when the wait would reach it", async () => {
    const error = apiError({ statusCode: 429 });
    const { generate, sleeps, callsTo } = setUp({ replies: { [HAIKU]: [error], [LUNA]: [VALID] } });
    const deadlineMs = CALL_MS + FIRST_WAIT_MS;
    expect(await generate({ ...request, deadlineMs })).toEqual({
      ok: false,
      error: {
        kind: "deadline",
        attempts: [{ ...common, model: HAIKU, outcome: "rate_limited", status: 429 }],
      },
    });
    expect(sleeps).toEqual([]);
    expect(callsTo(LUNA)).toHaveLength(0);
  });

  it("is checked before the next model", async () => {
    const error = apiError({ statusCode: 401 });
    const { generate, callsTo } = setUp({ replies: { [HAIKU]: [error], [LUNA]: [VALID] } });
    expect(await generate({ ...request, deadlineMs: CALL_MS })).toMatchObject({
      ok: false,
      error: { kind: "deadline", attempts: [{ outcome: "auth" }] },
    });
    expect(callsTo(LUNA)).toHaveLength(0);
  });

  it("stops a slow call", async () => {
    const { generate, callsTo } = setUp({ replies: { [HAIKU]: [slow], [LUNA]: [VALID] } });
    expect(await generate({ ...request, deadlineMs: 10 })).toEqual({
      ok: false,
      error: {
        kind: "deadline",
        attempts: [{ ...common, model: HAIKU, outcome: "deadline" }],
      },
    });
    expect(callsTo(LUNA)).toHaveLength(0);
  });
});

describe("an abort of the caller", () => {
  it("before the first call makes no call", async () => {
    const { generate, callsTo } = setUp({ replies: { [HAIKU]: [VALID] } });
    expect(await generate({ ...request, abortSignal: AbortSignal.abort() })).toEqual({
      ok: false,
      error: { kind: "aborted", attempts: [] },
    });
    expect(callsTo(HAIKU)).toHaveLength(0);
  });

  it.each([
    { name: "its own reason", failWith: (reason: unknown) => reason },
    { name: "a 200 of the SDK", failWith: () => apiError({ statusCode: 200 }) },
  ])("during a call that fails with $name stops there", async ({ failWith }) => {
    const caller = new AbortController();
    const reply = ({ abortSignal }: CallOptions): Promise<Answer> => {
      caller.abort(new Error("The client has gone"));
      return Promise.reject(failWith(abortSignal?.reason));
    };
    const { generate, sleeps, callsTo } = setUp({ replies: { [HAIKU]: [reply], [LUNA]: [VALID] } });
    expect(await generate({ ...request, abortSignal: caller.signal })).toEqual({
      ok: false,
      error: { kind: "aborted", attempts: [{ ...common, model: HAIKU, outcome: "aborted" }] },
    });
    expect(sleeps).toEqual([]);
    expect(callsTo(LUNA)).toHaveLength(0);
  });

  it("during the sleep before a retry makes no other call", async () => {
    const caller = new AbortController();
    const { generate, callsTo } = setUp({
      replies: { [HAIKU]: [apiError({ statusCode: 429 }), VALID] },
      onSleep: () => caller.abort(),
    });
    expect(await generate({ ...request, abortSignal: caller.signal })).toMatchObject({
      ok: false,
      error: { kind: "aborted", attempts: [{ outcome: "rate_limited" }] },
    });
    expect(callsTo(HAIKU)).toHaveLength(1);
  });
});

describe("any other error", () => {
  it("is thrown", async () => {
    const bug = new TypeError("x is not a function");
    const { generate } = setUp({ replies: { [HAIKU]: [bug], [LUNA]: [VALID] } });
    await expect(generate(request)).rejects.toBe(bug);
  });
});
