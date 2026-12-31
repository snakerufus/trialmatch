import { err, ok, type Result } from "@trialmatch/result";
import { APICallError, type FinishReason, generateText, NoObjectGeneratedError, Output } from "ai";
import { z } from "zod";
import type { Failure } from "./core/failure.js";
import type { Effort } from "./core/routes.js";
import { addUsage, normaliseUsage, type Usage } from "./core/usage.js";
import type { Model } from "./providers.js";

type Request<T> = { system: string; prompt: string; schema: z.ZodType<T> };

type Options = {
  effort: Effort;
  /** One limit for the answer and its repair together. */
  timeoutMs: number;
  abortSignal?: AbortSignal | undefined;
};

type CallOptions = {
  effort: Effort;
  /** Aborts at the time limit or when the caller aborts. */
  signal: AbortSignal;
  callerSignal: AbortSignal | undefined;
};

/** The status is absent when no HTTP answer arrived. */
type ProviderError = Omit<Failure, "kind"> & { kind: "provider"; usage?: Usage };
type Interrupted = { kind: "timeout"; usage?: Usage } | { kind: "aborted"; usage?: Usage };
type Refused = { kind: "refused"; usage: Usage };

/** The usage counts the tokens of every call that was paid, also when the last one failed. */
export type GenerationError =
  | ProviderError
  | Interrupted
  | { kind: "invalid_output"; message: string; attempts: 2; usage: Usage }
  | Refused;

type InvalidAnswer = { kind: "invalid_answer"; text: string; message: string; usage: Usage };
type CallError = ProviderError | Interrupted | Refused | InvalidAnswer;

const optionalText = z.string().optional().catch(undefined);

/** Where the providers write the code of an error. */
const ErrorData = z.object({
  error: z.object({
    code: optionalText,
    details: z.object({ error_code: optionalText }).optional().catch(undefined),
    type: optionalText,
  }),
});

/** Asks for an object that follows the schema. Attempts 2 means that the first was repaired. */
export async function generateStructured<T>(
  model: Model,
  request: Request<T>,
  { effort, timeoutMs, abortSignal }: Options,
): Promise<Result<{ output: T; usage: Usage; attempts: 1 | 2 }, GenerationError>> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = abortSignal ? AbortSignal.any([abortSignal, timeout]) : timeout;
  const options = { effort, signal, callerSignal: abortSignal };

  const first = await callModel(model, request, options);
  if (first.ok) return ok({ ...first.value, attempts: 1 });
  if (first.error.kind !== "invalid_answer") return err(first.error);

  const prompt = buildRepairPrompt(request.prompt, first.error);
  const second = await callModel(model, { ...request, prompt }, options);
  if (second.ok) {
    const { output, usage } = second.value;
    return ok({ output, usage: addUsage(first.error.usage, usage), attempts: 2 });
  }
  return err(toRepairError(second.error, first.error.usage));
}

async function callModel<T>(
  model: Model,
  { system, prompt, schema }: Request<T>,
  { effort, signal, callerSignal }: CallOptions,
): Promise<Result<{ output: T; usage: Usage }, CallError>> {
  try {
    const result = await generateText({
      model,
      instructions: system,
      prompt,
      output: Output.object({ schema }),
      maxRetries: 0,
      abortSignal: signal,
      reasoning: effort,
      providerOptions: {
        // With reasoning alone the SDK also asks both providers for a summary of it.
        openai: { reasoningSummary: null },
        ...(effort !== "none" && { anthropic: { effort } }),
      },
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
    return err(toCallError(error, callerSignal));
  }
}

/** The only place that reads the errors of the SDK. Throws again what is not a failed call. */
function toCallError(error: unknown, callerSignal: AbortSignal | undefined): CallError {
  // Before the class of the error: an abort can arrive as any value, or as an APICallError.
  if (callerSignal?.aborted) return { kind: "aborted" };
  if (NoObjectGeneratedError.isInstance(error) && error.usage !== undefined) {
    const { text = "", cause, finishReason } = error;
    const message = cause instanceof Error ? cause.message : error.message;
    return toAnswerError(finishReason, { text, message, usage: normaliseUsage(error.usage) });
  }
  if (APICallError.isInstance(error)) return toProviderError(error);
  if (error instanceof DOMException && error.name === "TimeoutError") return { kind: "timeout" };
  throw error;
}

function toProviderError(error: APICallError): ProviderError {
  const { message, statusCode, data, responseHeaders = {} } = error;
  const code = readCode(data);
  const retryAfterMs = readRetryAfterMs(responseHeaders);
  return {
    kind: "provider",
    message,
    ...(statusCode !== undefined && { status: statusCode }),
    ...(code !== undefined && { code }),
    ...(retryAfterMs !== undefined && { retryAfterMs }),
    ...(responseHeaders["x-should-retry"] === "false" && { doNotRetry: true as const }),
  };
}

function readCode(data: unknown): string | undefined {
  const parsed = ErrorData.safeParse(data);
  if (!parsed.success) return undefined;
  const { code, details, type } = parsed.data.error;
  return code ?? details?.error_code ?? type;
}

function readRetryAfterMs(headers: Record<string, string>): number | undefined {
  const milliseconds = readNumber(headers["retry-after-ms"]);
  if (milliseconds !== undefined) return milliseconds;
  const seconds = readNumber(headers["retry-after"]);
  return seconds === undefined ? undefined : seconds * 1000;
}

/** Undefined for anything that is not a plain number: retry-after can also be a date. */
function readNumber(text: string | undefined): number | undefined {
  return text !== undefined && /^\d+(\.\d+)?$/.test(text) ? Number(text) : undefined;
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
    case "timeout":
    case "aborted":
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
