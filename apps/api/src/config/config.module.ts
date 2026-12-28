import { Global, Module } from "@nestjs/common";
import { type Config, type ConfigError, parseConfig } from "./core/parse-config.js";

export const CONFIG = Symbol("CONFIG");

export function loadConfig(): Config {
  const result = parseConfig(process.env);
  if (!result.ok) {
    console.error(formatError(result.error));
    process.exit(1);
  }
  return result.value;
}

function formatError({ missing, invalid }: ConfigError): string {
  const lines = ["Invalid configuration"];
  if (missing.length > 0) lines.push(`Missing: ${missing.join(", ")}`);
  if (invalid.length > 0) lines.push(`Invalid: ${invalid.join(", ")}`);
  return lines.join("\n");
}

@Global()
@Module({
  providers: [{ provide: CONFIG, useFactory: loadConfig }],
  exports: [CONFIG],
})
export class ConfigModule {}
