import { describe, expect, it } from "vitest";
import { costUsd } from "./measure.ts";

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
