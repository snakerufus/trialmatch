import { describe, expect, it } from "vitest";
import type { Failure } from "./failure.js";
import { classify, DEFAULT_POLICY, type Policy } from "./policy.js";

type Action = ReturnType<typeof classify>;

const message = "The call failed";

describe("classify", () => {
  it.each<{ kind: Failure["kind"]; action: Action }>([
    { kind: "rate_limited", action: "retry" },
    { kind: "overloaded", action: "retry" },
    { kind: "server", action: "retry" },
    { kind: "network", action: "retry" },
    { kind: "spend_limit", action: "fallback" },
    { kind: "attempt_timeout", action: "fallback" },
    { kind: "auth", action: "fallback" },
    { kind: "not_found", action: "fallback" },
    { kind: "invalid_output", action: "fallback" },
    { kind: "refused", action: "fallback" },
    { kind: "bad_request", action: "fail" },
    { kind: "aborted", action: "fail" },
    { kind: "deadline", action: "fail" },
  ])("answers $action to the first $kind", ({ kind, action }) => {
    expect(classify({ kind, message }, 1, DEFAULT_POLICY)).toBe(action);
  });

  it.each<{ kind: Failure["kind"]; attempts: number; action: Action }>([
    { kind: "rate_limited", attempts: 2, action: "retry" },
    { kind: "rate_limited", attempts: 3, action: "fallback" },
    { kind: "overloaded", attempts: 1, action: "retry" },
    { kind: "overloaded", attempts: 2, action: "fallback" },
    { kind: "server", attempts: 1, action: "retry" },
    { kind: "server", attempts: 2, action: "fallback" },
    { kind: "network", attempts: 1, action: "retry" },
    { kind: "network", attempts: 2, action: "fallback" },
  ])("answers $action to $kind after attempt $attempts", ({ kind, attempts, action }) => {
    expect(classify({ kind, message }, attempts, DEFAULT_POLICY)).toBe(action);
  });

  it.each<{ name: string; failure: Omit<Failure, "message">; action: Action }>([
    {
      name: "retries when the wait is exactly the cap",
      failure: { kind: "rate_limited", retryAfterMs: 8000 },
      action: "retry",
    },
    {
      name: "falls back when the wait is just over the cap",
      failure: { kind: "rate_limited", retryAfterMs: 8001 },
      action: "fallback",
    },
    {
      name: "falls back when the provider says not to retry",
      failure: { kind: "server", doNotRetry: true },
      action: "fallback",
    },
    {
      name: "still fails when a failure without retry has both",
      failure: { kind: "bad_request", retryAfterMs: 8001, doNotRetry: true },
      action: "fail",
    },
  ])("$name", ({ failure, action }) => {
    expect(classify({ ...failure, message }, 1, DEFAULT_POLICY)).toBe(action);
  });

  it("follows the policy it receives", () => {
    const noRetries: Policy = {
      maxRetries: { rate_limited: 0, overloaded: 0, server: 0, network: 0 },
      backoff: DEFAULT_POLICY.backoff,
    };
    expect(classify({ kind: "server", message }, 1, noRetries)).toBe("fallback");
  });
});
