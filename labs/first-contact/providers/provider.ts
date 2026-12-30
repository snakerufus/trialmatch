export type Chunk =
  | { type: "text"; text: string }
  | { type: "usage"; inputTokens: number; outputTokens: number; reasoningTokens: number }
  | { type: "done"; stopReason: string };

export type StreamInput = { model: string; prompt: string; effort?: string };

type CallFailure = { status: "skipped" | "failed"; httpStatus?: number; code?: string | undefined };

/** Carries only a status and a code: a provider's message can repeat part of the API key. */
export class CallError extends Error {
  readonly failure: CallFailure;

  constructor(failure: CallFailure) {
    super([failure.status, failure.httpStatus, failure.code].filter(Boolean).join(" "));
    this.name = "CallError";
    this.failure = failure;
  }
}

/** An error event inside a stream: the HTTP status was already sent, and it was 200. */
export function streamError(code: string | null | undefined): CallError {
  return new CallError({ status: "failed", httpStatus: 200, code: code ?? "stream_error" });
}

/** An unused key in .env is an empty string, not undefined. */
export function requireKey(name: string): string {
  const key = process.env[name];
  if (!key) throw new CallError({ status: "skipped", code: "missing_key" });
  return key;
}

/** fetch reports a network failure as a TypeError with a cause; other TypeErrors are bugs. */
export function isNetworkError(error: unknown): boolean {
  return error instanceof TypeError && error.cause !== undefined;
}

export async function post(request: {
  url: string;
  headers?: Record<string, string>;
  body: unknown;
  signal: AbortSignal;
  errorCode: (body: unknown) => string | undefined;
}): Promise<ReadableStream<Uint8Array>> {
  const { url, headers, body, signal, errorCode } = request;
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal,
  }).catch((error: unknown) => {
    if (isNetworkError(error)) throw new CallError({ status: "skipped", code: "unreachable" });
    throw error;
  });
  if (!response.ok) {
    const code = errorCode(await response.json().catch(() => undefined));
    throw new CallError({ status: "failed", httpStatus: response.status, code });
  }
  if (response.body === null) throw streamError("empty_response");
  return response.body;
}
