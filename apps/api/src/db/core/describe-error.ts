export type ErrorDescription = Readonly<{
  name: string;
  code: string | number | null;
  message: string;
}>;

/**
 * Keeps three fields only: other properties of a driver error may hold the connection URL.
 * The code matters because a refused connection to "localhost" has an empty message.
 */
export function describeError(cause: unknown): ErrorDescription {
  if (!(cause instanceof Error)) {
    return { name: "UnknownError", code: null, message: "A value that is not an Error was thrown" };
  }
  return { name: cause.name, code: codeOf(cause), message: cause.message };
}

function codeOf(error: Error): string | number | null {
  if (!("code" in error)) return null;
  const { code } = error;
  return typeof code === "string" || typeof code === "number" ? code : null;
}
