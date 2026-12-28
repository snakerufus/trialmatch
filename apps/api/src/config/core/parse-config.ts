import { err, ok, type Result } from "@trialmatch/result";
import { z } from "zod";

const port = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.number().int().min(1).max(65535));

// The host is not encoded in the URL, so characters that would change its meaning are refused.
const host = z.string().regex(/^[^/@:?#\s]+$/);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: port.default(3000),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  POSTGRES_HOST: host,
  POSTGRES_PORT: port,
  POSTGRES_USER: z.string(),
  POSTGRES_PASSWORD: z.string(),
  POSTGRES_DB: z.string(),
});

type Env = z.infer<typeof envSchema>;

export type Config = Readonly<{
  nodeEnv: Env["NODE_ENV"];
  port: number;
  logLevel: Env["LOG_LEVEL"];
  databaseUrl: string;
}>;

/** Names of the variables only: values may be secrets. */
export type ConfigError = { missing: string[]; invalid: string[] };

type RawEnv = Record<string, string | undefined>;

export function parseConfig(rawEnv: RawEnv): Result<Config, ConfigError> {
  const env = withoutEmptyValues(rawEnv);
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    return err(toConfigError(parsed.error, env));
  }
  return ok(toConfig(parsed.data));
}

function withoutEmptyValues(env: RawEnv): RawEnv {
  return Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ""));
}

function toConfigError(error: z.ZodError, env: RawEnv): ConfigError {
  const names = error.issues.map((issue) => String(issue.path[0]));
  return {
    missing: names.filter((name) => env[name] === undefined),
    invalid: names.filter((name) => env[name] !== undefined),
  };
}

function toConfig(env: Env): Config {
  return Object.freeze({
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    logLevel: env.LOG_LEVEL,
    databaseUrl: buildDatabaseUrl(env),
  });
}

function buildDatabaseUrl(env: Env): string {
  const user = encodeURIComponent(env.POSTGRES_USER);
  const password = encodeURIComponent(env.POSTGRES_PASSWORD);
  const db = encodeURIComponent(env.POSTGRES_DB);
  return `postgresql://${user}:${password}@${env.POSTGRES_HOST}:${env.POSTGRES_PORT}/${db}`;
}
