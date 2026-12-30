import { describe, expect, it } from "vitest";
import { addUsage, normaliseUsage } from "./usage.js";

describe("normaliseUsage", () => {
  it("reads every field from its place in the SDK usage", () => {
    const sdkUsage = {
      inputTokens: 100,
      inputTokenDetails: { cacheReadTokens: 60, cacheWriteTokens: 30 },
      outputTokens: 50,
      outputTokenDetails: { reasoningTokens: 20 },
    };
    expect(normaliseUsage(sdkUsage)).toEqual({
      inputTokens: 100,
      outputTokens: 50,
      cacheReadTokens: 60,
      cacheWriteTokens: 30,
      reasoningTokens: 20,
    });
  });

  it("turns every missing field into 0", () => {
    const sdkUsage = {
      inputTokens: undefined,
      inputTokenDetails: { cacheReadTokens: undefined, cacheWriteTokens: undefined },
      outputTokens: undefined,
      outputTokenDetails: { reasoningTokens: undefined },
    };
    expect(normaliseUsage(sdkUsage)).toEqual({
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
    });
  });
});

describe("addUsage", () => {
  it("sums every field", () => {
    const first = {
      inputTokens: 100,
      outputTokens: 50,
      cacheReadTokens: 60,
      cacheWriteTokens: 30,
      reasoningTokens: 20,
    };
    const second = {
      inputTokens: 1,
      outputTokens: 2,
      cacheReadTokens: 3,
      cacheWriteTokens: 4,
      reasoningTokens: 5,
    };
    expect(addUsage(first, second)).toEqual({
      inputTokens: 101,
      outputTokens: 52,
      cacheReadTokens: 63,
      cacheWriteTokens: 34,
      reasoningTokens: 25,
    });
  });
});
