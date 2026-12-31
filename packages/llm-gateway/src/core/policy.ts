import type { Failure } from "./failure.js";

type RetriedKind = "rate_limited" | "overloaded" | "server" | "network";

export type Policy = {
  maxRetries: Record<RetriedKind, number>;
  backoff: { baseMs: number; capMs: number };
};

export const DEFAULT_POLICY: Policy = {
  maxRetries: { rate_limited: 2, overloaded: 1, server: 1, network: 1 },
  backoff: { baseMs: 500, capMs: 8000 },
};

/** A new kind of failure does not compile until it is here or in RetriedKind. */
const ACTION_WITHOUT_RETRY: Record<Exclude<Failure["kind"], RetriedKind>, "fallback" | "fail"> = {
  spend_limit: "fallback",
  attempt_timeout: "fallback",
  auth: "fallback",
  not_found: "fallback",
  invalid_output: "fallback",
  refused: "fallback",
  bad_request: "fail",
  aborted: "fail",
  deadline: "fail",
};

/** attemptsOnThisModel counts the attempt that has just failed: it starts from 1. */
export function classify(
  failure: Failure,
  attemptsOnThisModel: number,
  policy: Policy,
): "retry" | "fallback" | "fail" {
  const { kind, retryAfterMs = 0, doNotRetry } = failure;
  if (!isRetried(kind)) return ACTION_WITHOUT_RETRY[kind];

  const hasRetriesLeft = attemptsOnThisModel <= policy.maxRetries[kind];
  const isWaitAccepted = retryAfterMs <= policy.backoff.capMs;
  return hasRetriesLeft && isWaitAccepted && !doNotRetry ? "retry" : "fallback";
}

function isRetried(kind: Failure["kind"]): kind is RetriedKind {
  return !(kind in ACTION_WITHOUT_RETRY);
}
