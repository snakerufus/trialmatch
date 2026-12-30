import { err, ok, type Result } from "@trialmatch/result";
import { APICallError, type FinishReason, generateText, NoObjectGeneratedError, Output } from "ai";
import type { z } from "zod";
import { addUsage, normaliseUsage, type Usage } from "./core/usage.js";
import type { Model } from "./providers.js";

// A long answer can take one minute on a local model.
const TIMEOUT_MS = 3 * 60 * 1000;

type Request<T> = { system: string; prompt: string; schema: z.ZodType<T> };

type ProviderError = {
  kind: "provider";
  /** Absent when no HTTP answer arrived: a network error or a timeout. */
  status?: number | undefined;
  message: string;
  usage?: Usage;
};
type Refused = { kind: "refused"; usage: Usage };

/** The usage counts the tokens of every call that was paid, also when the last one failed. */
export type GenerationError =
  | ProviderError
  | { kind: "invalid_output"; message: string; attempts: 2; usage: Usage }
  | Refused;

type InvalidAnswer = { kind: "invalid_answer"; text: string; message: string; usage: Usage };
type CallError = ProviderError | Refused | InvalidAnswer;

/** Asks for an object that follows the schema. Attempts 2 means that the first was repaired. */
export async function generateStructured<T>(
  model: Model,
  request: Request<T>,
): Promise<Result<{ output: T; usage: Usage; attempts: 1 | 2 }, GenerationError>> {
  const first = await callModel(model, request);
  if (first.ok) return ok({ ...first.value, attempts: 1 });
  if (first.error.kind !== "invalid_answer") return err(first.error);

  const prompt = buildRepairPrompt(request.prompt, first.error);
  const second = await callModel(model, { ...request, prompt });
  if (second.ok) {
    const { output, usage } = second.value;
    return ok({ output, usage: addUsage(first.error.usage, usage), attempts: 2 });
  }
  return err(toRepairError(second.error, first.error.usage));
}

async function callModel<T>(
  model: Model,
  { system, prompt, schema }: Request<T>,
): Promise<Result<{ output: T; usage: Usage }, CallError>> {
  try {
    const result = await generateText({
      model,
      instructions: system,
      prompt,
      output: Output.object({ schema }),
      maxRetries: 0,
      timeout: TIMEOUT_MS,
    });
    const usage = normaliseUsage(result.usage);
    const { finishReason, text } = result;
    // Before output: it throws when there is no text, and it can hold a cut answer that parses.
    if (finishReason !== "stop") {
      const message = `The answer is not complete. Finish reason: ${finishReason}.`;
      return err(toAnswerError(finishReason, { text, message, usage }));
    }
    return ok({ output: result.output, usage });
  } catch (error) {
    return err(toCallError(error));
  }
}

/** The only place that reads the errors of the SDK. Throws again what is not a failed call. */
function toCallError(error: unknown): CallError {
  if (NoObjectGeneratedError.isInstance(error) && error.usage !== undefined) {
    const { text = "", cause, finishReason } = error;
    const message = cause instanceof Error ? cause.message : error.message;
    return toAnswerError(finishReason, { text, message, usage: normaliseUsage(error.usage) });
  }
  if (APICallError.isInstance(error)) {
    return { kind: "provider", status: error.statusCode, message: error.message };
  }
  if (error instanceof DOMException && error.name === "TimeoutError") {
    return { kind: "provider", message: error.message };
  }
  throw error;
}

function toAnswerError(
  finishReason: FinishReason | undefined,
  answer: Omit<InvalidAnswer, "kind">,
): Refused | InvalidAnswer {
  if (finishReason === "content-filter") return { kind: "refused", usage: answer.usage };
  return { kind: "invalid_answer", ...answer };
}

function toRepairError(error: CallError, firstUsage: Usage): GenerationError {
  switch (error.kind) {
    case "provider":
      return { ...error, usage: firstUsage };
    case "refused":
      return { kind: "refused", usage: addUsage(firstUsage, error.usage) };
    case "invalid_answer": {
      const usage = addUsage(firstUsage, error.usage);
      return { kind: "invalid_output", message: error.message, attempts: 2, usage };
    }
  }
}

function buildRepairPrompt(prompt: string, { text, message }: InvalidAnswer): string {
  return `${prompt}

Your previous answer was not valid.

Previous answer:
${text || "(empty)"}

Problem:
${message}

Answer again with a corrected object that follows the schema.`;
}
