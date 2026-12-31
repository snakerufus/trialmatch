import { describe, expect, it } from "vitest";
import { type Failure, providerFailureKind } from "./failure.js";

const OWN_LIMIT = "You have reached your specified API usage limits.";

describe("providerFailureKind", () => {
  it.each<{ status: number | undefined; kind: Failure["kind"] }>([
    { status: undefined, kind: "network" },
    { status: 200, kind: "network" },
    { status: 204, kind: "network" },
    { status: 401, kind: "auth" },
    { status: 403, kind: "auth" },
    { status: 404, kind: "not_found" },
    { status: 429, kind: "rate_limited" },
    { status: 503, kind: "overloaded" },
    { status: 529, kind: "overloaded" },
    { status: 408, kind: "server" },
    { status: 409, kind: "server" },
    { status: 500, kind: "server" },
    { status: 502, kind: "server" },
    { status: 504, kind: "server" },
    { status: 400, kind: "bad_request" },
    { status: 422, kind: "bad_request" },
  ])("reads status $status as $kind", ({ status, kind }) => {
    expect(providerFailureKind({ status, message: "The call failed" })).toBe(kind);
  });

  it.each([
    { code: "enforced_spend_limit_reached", status: 429 },
    { code: "billing_error", status: 402 },
    { code: "credit_balance_exhausted", status: 429 },
    { code: "organization_usage_limit_exceeded", status: 429 },
    { code: "organization_spend_limit_exceeded", status: 429 },
    { code: "project_spend_limit_exceeded", status: 429 },
    { code: "api_key_spend_limit_exceeded", status: 429 },
    { code: "insufficient_quota", status: 429 },
  ])("reads code $code as spend_limit before status $status", ({ code, status }) => {
    expect(providerFailureKind({ status, code, message: "The call failed" })).toBe("spend_limit");
  });

  it.each([{ status: 400 }, { status: 429 }, { status: undefined }])(
    "reads the message of Anthropic's own limit as spend_limit with status $status",
    ({ status }) => {
      expect(providerFailureKind({ status, message: OWN_LIMIT })).toBe("spend_limit");
    },
  );

  it("ignores the words of that limit when the message does not start with them", () => {
    const message = `Invalid prompt: "${OWN_LIMIT}"`;
    expect(providerFailureKind({ status: 400, message })).toBe("bad_request");
  });

  it("reads the status when the code is not a spend limit", () => {
    const call = { status: 429, code: "rate_limit_exceeded", message: "The call failed" };
    expect(providerFailureKind(call)).toBe("rate_limited");
  });
});
