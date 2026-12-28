import { pino } from "pino";
import { describe, expect, it } from "vitest";
import { REDACT_PATHS } from "./redact-paths.js";

const REDACTED = "[Redacted]";

function logLine(fields: object): string {
  const lines: string[] = [];
  const logger = pino({ redact: REDACT_PATHS }, { write: (line) => lines.push(line) });
  logger.info(fields);
  return lines.join("");
}

describe("REDACT_PATHS", () => {
  it.each([
    {
      name: "the authorization header",
      fields: { req: { headers: { authorization: "secret-1", host: "localhost" } } },
      expected: { req: { headers: { authorization: REDACTED, host: "localhost" } } },
    },
    {
      name: "the x-api-key header",
      fields: { req: { headers: { "x-api-key": "secret-1", host: "localhost" } } },
      expected: { req: { headers: { "x-api-key": REDACTED, host: "localhost" } } },
    },
    {
      name: "top-level fields",
      fields: { password: "secret-1", apiKey: "secret-2", name: "ada" },
      expected: { password: REDACTED, apiKey: REDACTED, name: "ada" },
    },
    {
      name: "fields one level deep",
      fields: { user: { password: "secret-1", apiKey: "secret-2", name: "ada" } },
      expected: { user: { password: REDACTED, apiKey: REDACTED, name: "ada" } },
    },
    {
      name: "fields one level deep inside params",
      fields: { params: { user: { password: "secret-1", apiKey: "secret-2", name: "ada" } } },
      expected: { params: { user: { password: REDACTED, apiKey: REDACTED, name: "ada" } } },
    },
  ])("censors $name", ({ fields, expected }) => {
    const line = logLine(fields);
    expect(JSON.parse(line)).toMatchObject(expected);
    expect(line).not.toContain("secret-");
  });
});
