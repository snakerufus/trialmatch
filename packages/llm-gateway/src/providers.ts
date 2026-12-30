import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import { type ModelRef, splitModelRef } from "./core/model-ref.js";

/** Without the string form of the SDK, which would send the call through another gateway. */
export type Model = Exclude<LanguageModel, string>;

type ModelOptions = {
  modelRefs: readonly ModelRef[];
  anthropicApiKey?: string | undefined;
  openaiApiKey?: string | undefined;
  ollamaBaseUrl?: string | undefined;
};

// Always passed: without a base URL the SDK reads one from the environment.
const ANTHROPIC_BASE_URL = "https://api.anthropic.com/v1";
const OPENAI_BASE_URL = "https://api.openai.com/v1";
const OLLAMA_BASE_URL = "http://localhost:11434/v1";

/** A model whose provider has no key is absent from the map. */
export function createModels({ modelRefs, ...options }: ModelOptions): Map<ModelRef, Model> {
  const models = new Map<ModelRef, Model>();
  for (const ref of modelRefs) {
    const model = createModel(ref, options);
    if (model !== undefined) models.set(ref, model);
  }
  return models;
}

function createModel(
  ref: ModelRef,
  { anthropicApiKey, openaiApiKey, ollamaBaseUrl }: Omit<ModelOptions, "modelRefs">,
): Model | undefined {
  const { provider, model } = splitModelRef(ref);
  switch (provider) {
    case "anthropic":
      if (!anthropicApiKey) return undefined;
      return createAnthropic({ apiKey: anthropicApiKey, baseURL: ANTHROPIC_BASE_URL })(model);
    case "openai":
      if (!openaiApiKey) return undefined;
      return createOpenAI({ apiKey: openaiApiKey, baseURL: OPENAI_BASE_URL })(model);
    case "ollama":
      return createOpenAICompatible({
        name: "ollama",
        baseURL: ollamaBaseUrl || OLLAMA_BASE_URL,
        // Without it the SDK drops the schema and asks for generic JSON.
        supportsStructuredOutputs: true,
        transformRequestBody: addSchemaMessage,
      })(model);
    default:
      provider satisfies never;
      return undefined;
  }
}

/** Ollama only constrains the answer with the schema: the model reads it from this message. */
function addSchemaMessage(body: Record<string, any>): Record<string, any> {
  const schema: unknown = body.response_format?.json_schema?.schema;
  if (schema === undefined) return body;
  const content = `Answer with JSON that follows this JSON schema:\n${JSON.stringify(schema)}`;
  return { ...body, messages: [{ role: "system", content }, ...body.messages] };
}
