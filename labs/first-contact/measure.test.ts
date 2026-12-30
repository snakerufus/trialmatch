import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { costUsd, measure } from "./measure.ts";
import type { Chunk } from "./providers/provider.ts";

const tokens = { inputTokens: 2_000_000, outputTokens: 1_000_000 };

describe("costUsd", () => {
  it("adds input and output at the prices of a known model", () => {
    // 2 MTok at 0.1 plus 1 MTok at 0.5.
    expect(costUsd("anthropic:claude-haiku-5-5", tokens)).toBeCloseTo(0.7, 10);
  });

  it("throws for an unknown model", () => {
    expect(() => costUsd("anthropic:unknown", tokens)).toThrow("failed unknown_model");
  });
});

describe("measure", () => {
  const model = "anthropic:claude-haiku-5-5";
  const usage: Chunk = { type: "usage", inputTokens: 25, outputTokens: 15, reasoningTokens: 5 };
  const done: Chunk = { type: "done", stopReason: "end_turn" };

  // The clock moves only when a generator advances it.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["performance"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("throws for a stream without done", async () => {
    async function* chunks(): AsyncIterable<Chunk> {
      yield { type: "text", text: "Hello" };
      yield usage;
    }
    await expect(measure(model, chunks())).rejects.toThrow("failed incomplete_stream");
  });

  it("throws for a stream without usage", async () => {
    async function* chunks(): AsyncIterable<Chunk> {
      yield { type: "text", text: "Hello" };
      yield done;
    }
    await expect(measure(model, chunks())).rejects.toThrow("failed incomplete_stream");
  });

  it("has a null ttftMs when there is no visible text", async () => {
    async function* chunks(): AsyncIterable<Chunk> {
      vi.advanceTimersByTime(100);
      yield { type: "text", text: "" };
      yield usage;
      yield done;
    }
    expect(await measure(model, chunks())).toMatchObject({ ttftMs: null, totalMs: 100, text: "" });
  });

  it("sets ttftMs at the first non-empty text and does not move it later", async () => {
    async function* chunks(): AsyncIterable<Chunk> {
      vi.advanceTimersByTime(100);
      yield { type: "text", text: "" };
      vi.advanceTimersByTime(200);
      yield { type: "text", text: "Hel" };
      vi.advanceTimersByTime(400);
      yield { type: "text", text: "lo" };
      yield usage;
      yield done;
    }
    expect(await measure(model, chunks())).toMatchObject({
      ttftMs: 300,
      totalMs: 700,
      text: "Hello",
    });
  });
});
