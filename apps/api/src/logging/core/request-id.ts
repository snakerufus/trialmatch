const VALID_REQUEST_ID = /^[A-Za-z0-9._-]{1,128}$/;

type HeaderValue = string | string[] | undefined;

/** Keeps a valid incoming id; anything else is replaced, so a client cannot inject text into the logs. */
export function chooseRequestId(incoming: HeaderValue, generate: () => string): string {
  const isValid = typeof incoming === "string" && VALID_REQUEST_ID.test(incoming);
  return isValid ? incoming : generate();
}
