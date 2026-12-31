export type Failure = {
  kind:
    | "rate_limited"
    | "spend_limit"
    | "overloaded"
    | "server"
    | "network"
    | "attempt_timeout"
    | "auth"
    | "not_found"
    | "bad_request"
    | "invalid_output"
    | "refused"
    | "aborted"
    | "deadline";
  message: string;
  status?: number;
  code?: string;
  retryAfterMs?: number;
  doNotRetry?: true;
};

type FailedCall = {
  /** Absent when no HTTP answer arrived. */
  status?: number | undefined;
  code?: string | undefined;
  message: string;
};

const SPEND_LIMIT_CODES: ReadonlySet<string> = new Set([
  // Anthropic
  "enforced_spend_limit_reached",
  "billing_error",
  // OpenAI
  "credit_balance_exhausted",
  "organization_usage_limit_exceeded",
  "organization_spend_limit_exceeded",
  "project_spend_limit_exceeded",
  "api_key_spend_limit_exceeded",
  "insufficient_quota",
]);

/** The spend limit comes first: its status is shared with failures that a retry can solve. */
export function providerFailureKind({ status, code, message }: FailedCall): Failure["kind"] {
  if (isSpendLimitCode(code) || isAnthropicOwnLimit(message)) return "spend_limit";
  return kindOfStatus(status);
}

function isSpendLimitCode(code: string | undefined): boolean {
  return code !== undefined && SPEND_LIMIT_CODES.has(code);
}

/**
 * The limit that a customer sets on their own Anthropic account arrives as an
 * invalid_request_error with no code: only the message tells it from a bad request.
 */
function isAnthropicOwnLimit(message: string): boolean {
  return message.startsWith("You have reached your specified");
}

function kindOfStatus(status: number | undefined): Failure["kind"] {
  // A 2xx is a failure when the body is cut or is not JSON.
  if (status === undefined || (status >= 200 && status < 300)) return "network";
  switch (status) {
    case 401:
    case 403:
      return "auth";
    case 404:
      return "not_found";
    case 429:
      return "rate_limited";
    case 503:
    case 529:
      return "overloaded";
    case 408:
    case 409:
      return "server";
    default:
      return status >= 500 && status < 600 ? "server" : "bad_request";
  }
}
