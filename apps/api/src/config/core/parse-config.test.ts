import { err, ok } from "@trialmatch/result";
import { describe, expect, it } from "vitest";
import { parseConfig } from "./parse-config.js";

const required = {
  POSTGRES_HOST: "localhost",
  POSTGRES_PORT: "5432",
  POSTGRES_USER: "app",
  POSTGRES_PASSWORD: "example",
  POSTGRES_DB: "trials",
};

const defaults = {
  nodeEnv: "development",
  port: 3000,
  logLevel: "info",
  logFile: null,
  databaseUrl: "postgresql://app:example@localhost:5432/trials",
};

describe("parseConfig on valid variables", () => {
  it.each([
    { name: "applies the defaults", env: {}, expected: defaults },
    {
      name: "applies the defaults to empty strings",
      env: {
        NODE_ENV: "",
        PORT: "",
        LOG_LEVEL: "",
        LOG_FILE: "",
        LOG_FILE_MAX_SIZE_MB: "",
        LOG_FILE_MAX_FILES: "",
      },
      expected: defaults,
    },
    {
      name: "reads every variable",
      env: { NODE_ENV: "production", PORT: "8080", LOG_LEVEL: "warn" },
      expected: { ...defaults, nodeEnv: "production", port: 8080, logLevel: "warn" },
    },
    { name: "accepts the lowest port", env: { PORT: "1" }, expected: { ...defaults, port: 1 } },
    {
      name: "accepts the highest port",
      env: { PORT: "65535" },
      expected: { ...defaults, port: 65535 },
    },
    {
      name: "applies the default limits to a log file",
      env: { LOG_FILE: "logs/app.log" },
      expected: { ...defaults, logFile: { path: "logs/app.log", maxSizeMb: 10, maxFiles: 7 } },
    },
    {
      name: "reads the limits of a log file",
      env: { LOG_FILE: "logs/app.log", LOG_FILE_MAX_SIZE_MB: "1", LOG_FILE_MAX_FILES: "30" },
      expected: { ...defaults, logFile: { path: "logs/app.log", maxSizeMb: 1, maxFiles: 30 } },
    },
    {
      name: "ignores the limits without a log file",
      env: { LOG_FILE_MAX_SIZE_MB: "1", LOG_FILE_MAX_FILES: "30" },
      expected: defaults,
    },
    {
      name: "encodes user, password and db in the URL",
      env: { POSTGRES_USER: "a@b", POSTGRES_PASSWORD: "p:/?#%", POSTGRES_DB: "my db" },
      expected: {
        ...defaults,
        databaseUrl: "postgresql://a%40b:p%3A%2F%3F%23%25@localhost:5432/my%20db",
      },
    },
  ])("$name", ({ env, expected }) => {
    expect(parseConfig({ ...required, ...env })).toEqual(ok(expected));
  });

  it("returns a frozen config", () => {
    const result = parseConfig(required);
    expect(result.ok && Object.isFrozen(result.value)).toBe(true);
  });
});

describe("parseConfig on missing variables", () => {
  it.each([
    { variable: "POSTGRES_HOST" },
    { variable: "POSTGRES_PORT" },
    { variable: "POSTGRES_USER" },
    { variable: "POSTGRES_PASSWORD" },
    { variable: "POSTGRES_DB" },
  ])("reports $variable as missing", ({ variable }) => {
    expect(parseConfig({ ...required, [variable]: undefined })).toEqual(
      err({ missing: [variable], invalid: [] }),
    );
  });

  it("counts an empty string as missing", () => {
    expect(parseConfig({ ...required, POSTGRES_PASSWORD: "" })).toEqual(
      err({ missing: ["POSTGRES_PASSWORD"], invalid: [] }),
    );
  });

  it("reports missing and invalid variables together, by name only", () => {
    expect(parseConfig({ ...required, POSTGRES_DB: "", PORT: "abc", LOG_LEVEL: "loud" })).toEqual(
      err({ missing: ["POSTGRES_DB"], invalid: ["PORT", "LOG_LEVEL"] }),
    );
  });
});

describe("parseConfig on invalid variables", () => {
  it.each([
    { variable: "NODE_ENV", value: "staging" },
    { variable: "LOG_LEVEL", value: "verbose" },
    ...["0", "65536", "-1", "abc", "0x10", "1e3", "3000.0", " 3000 "].flatMap((value) => [
      { variable: "PORT", value },
      { variable: "POSTGRES_PORT", value },
    ]),
    ...["0", "-1", "1.5", "abc"].flatMap((value) => [
      { variable: "LOG_FILE_MAX_SIZE_MB", value },
      { variable: "LOG_FILE_MAX_FILES", value },
    ]),
    ...["db/x", "a@b", "db:1", "db?x", "db#x", "my db"].map((value) => ({
      variable: "POSTGRES_HOST",
      value,
    })),
  ])("refuses $variable '$value'", ({ variable, value }) => {
    expect(parseConfig({ ...required, [variable]: value })).toEqual(
      err({ missing: [], invalid: [variable] }),
    );
  });
});
