import type { TransportMultiOptions } from "pino";
import type { Config } from "../../config/core/parse-config.js";

type LogTransportConfig = Pick<Config, "logLevel" | "logFile">;

/** Without a log file there is no transport: pino writes to stdout from the main thread. */
export function buildLogTransport({
  logLevel,
  logFile,
}: LogTransportConfig): TransportMultiOptions | undefined {
  if (logFile === null) return undefined;
  // A target without a level drops everything below "info", whatever the level of the logger.
  return {
    targets: [
      { target: "pino/file", level: logLevel, options: { destination: 1 } },
      {
        target: "pino-roll",
        level: logLevel,
        options: {
          file: logFile.path,
          frequency: "daily",
          dateFormat: "yyyy-MM-dd",
          size: `${logFile.maxSizeMb}m`,
          mkdir: true,
          limit: { count: logFile.maxFiles, removeOtherLogFiles: true },
        },
      },
    ],
  };
}
