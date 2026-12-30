import { describe, expect, it } from "vitest";
import { type ModelRef, splitModelRef } from "./model-ref.js";

describe("splitModelRef", () => {
  it.each<{ ref: ModelRef; provider: string; model: string }>([
    { ref: "anthropic:claude-haiku-5-5", provider: "anthropic", model: "claude-haiku-5-5" },
    { ref: "openai:gpt-6-luna", provider: "openai", model: "gpt-6-luna" },
    { ref: "ollama:gpt-oss:20b", provider: "ollama", model: "gpt-oss:20b" },
  ])("splits $ref at the first colon", ({ ref, provider, model }) => {
    expect(splitModelRef(ref)).toEqual({ provider, model });
  });
});
