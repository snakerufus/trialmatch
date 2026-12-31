import { err, ok, type Result } from "@trialmatch/result";
import type { z } from "zod";
import { fullJitterDelayMs } from "./core/backoff.js";
import { type Failure, providerFailureKind } from "./core/failure.js";
import type { ModelRef } from "./core/model-ref.js";
import { classify, type Policy } from "./core/policy.js";
import { type Effort, resolveRoute, type RouteEntry, type Routes } from "./core/routes.js";
import type { Usage } from "./core/usage.js";
import { generateStructured, type GenerationError } from "./generate-structured.js";
import type { Model } from "./providers.js";

type Clock = { now(): number };

type GatewayOptions = {
  models: ReadonlyMap<ModelRef, Model>;
  routes: Routes;
  policy: Policy;
  /** In whole milliseconds, like Date. */
  clock: Clock;
  random: () => number;
  sleep: (ms: number) => Promise<void>;
};

export type GatewayRequest<T> = {
  task: string;
  requestId: string;
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  /** A duration, counted from the call to generate. */
  deadlineMs?: number | undefined;
  /** An abort during the wait before a retry is noticed when the wait ends. */
  abortSignal?: AbortSignal | undefined;
};

/** One request to one model, with the repair of its answer if there was one. */
export type Attempt = {
  model: ModelRef;
  effort: Effort;
  outcome: "ok" | Failure["kind"];
  /** True only for a valid answer that needed the repair. */
  repaired: boolean;
  latencyMs: number;
  status?: number | undefined;
  code?: string | undefined;
  usage?: Usage | undefined;
};

export type GatewayResponse<T> = { output: T; model: ModelRef; attempts: Attempt[] };

export type GatewayError =
  | { kind: "all_failed" | "deadline" | "aborted" | "unknown_task"; attempts: Attempt[] }
  /** The message of the provider, to find our bug. Never send it to a client. */
  | { kind: "bad_request"; message: string; attempts: Attempt[] };

export type Generate = <T>(
  request: GatewayRequest<T>,
) => Promise<Result<GatewayResponse<T>, GatewayError>>;

export function createGateway(options: GatewayOptions): { generate: Generate } {
  return { generate: (request) => generate(options, request) };
}

async function generate<T>(
  { models, routes, policy, clock, random, sleep }: GatewayOptions,
  request: GatewayRequest<T>,
): Promise<Result<GatewayResponse<T>, GatewayError>> {
  const { task, deadlineMs = Infinity, abortSignal } = request;
  const deadline = clock.now() + deadlineMs;
  const attempts: Attempt[] = [];
  const route = resolveRoute(routes, task);
  if (!route.ok) return err({ kind: "unknown_task", attempts });

  for (const entry of route.value) {
    const model = models.get(entry.model);
    // The provider has no key: whoever built the map knows it.
    if (model === undefined) continue;

    for (let attemptsOnThisModel = 1; ; attemptsOnThisModel++) {
      // The SDK does not check a signal that is already aborted.
      if (abortSignal?.aborted) return err({ kind: "aborted", attempts });
      const timeLeftMs = deadline - clock.now();
      if (timeLeftMs <= 0) return err({ kind: "deadline", attempts });

      const { attempt, result } = await runAttempt(model, request, { entry, timeLeftMs, clock });
      attempts.push(attempt);
      if (result.ok) return ok({ output: result.value, model: entry.model, attempts });

      const failure = result.error;
      const action = classify(failure, attemptsOnThisModel, policy);
      if (action === "fail") return err(toGatewayError(failure, attempts));
      if (action === "fallback") break;

      const jitterMs = fullJitterDelayMs(attemptsOnThisModel - 1, policy.backoff, random);
      const waitMs = Math.max(jitterMs, failure.retryAfterMs ?? 0);
      if (clock.now() + waitMs >= deadline) return err({ kind: "deadline", attempts });
      await sleep(waitMs);
    }
  }
  return err({ kind: "all_failed", attempts });
}

async function runAttempt<T>(
  model: Model,
  request: GatewayRequest<T>,
  { entry, timeLeftMs, clock }: { entry: RouteEntry; timeLeftMs: number; clock: Clock },
): Promise<{ attempt: Attempt; result: Result<T, Failure> }> {
  const { model: ref, effort } = entry;
  const start = clock.now();
  const result = await generateStructured(model, request, {
    effort,
    timeoutMs: Math.min(entry.timeoutMs, timeLeftMs),
    abortSignal: request.abortSignal,
  });
  const common = { model: ref, effort, latencyMs: clock.now() - start };

  if (result.ok) {
    const { output, usage, attempts } = result.value;
    const attempt: Attempt = { ...common, outcome: "ok", repaired: attempts === 2, usage };
    return { attempt, result: ok(output) };
  }
  const { usage } = result.error;
  const failure = toFailure(result.error, timeLeftMs < entry.timeoutMs);
  const { kind: outcome, status, code } = failure;
  const attempt: Attempt = { ...common, outcome, repaired: false, status, code, usage };
  return { attempt, result: err(failure) };
}

function toFailure(error: GenerationError, isDeadlineShorter: boolean): Failure {
  switch (error.kind) {
    case "provider":
      return { ...error, kind: providerFailureKind(error) };
    case "timeout":
      return isDeadlineShorter
        ? { kind: "deadline", message: "The deadline of the request has passed" }
        : { kind: "attempt_timeout", message: "The model did not answer in time" };
    case "aborted":
      return { kind: "aborted", message: "The caller has aborted" };
    case "refused":
      return { kind: "refused", message: "The model refused to answer" };
    case "invalid_output":
      return { kind: "invalid_output", message: error.message };
  }
}

function toGatewayError({ kind, message }: Failure, attempts: Attempt[]): GatewayError {
  if (kind === "bad_request") return { kind, message, attempts };
  if (kind === "aborted" || kind === "deadline") return { kind, attempts };
  // classify answers "fail" to no other kind.
  return { kind: "all_failed", attempts };
}
