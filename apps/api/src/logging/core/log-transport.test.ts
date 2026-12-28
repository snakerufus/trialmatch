import { describe, expect, it } from "vitest";
import { buildLogTransport } from "./log-transport.js";

describe("buildLogTransport", () => {
  it("returns no transport without a log file", () => {
    expect(buildLogTransport({ logLevel: "info", logFile: null })).toBeUndefined();
  });

  it("writes to stdout and to a rotated file, both at the configured level", () => {
    const logFile = { path: "logs/app.log", maxSizeMb: 5, maxFiles: 3 };
    expect(buildLogTransport({ logLevel: "debug", logFile })).toEqual({
      targets: [
        { target: "pino/file", level: "debug", options: { destination: 1 } },
        {
          target: "pino-roll",
          level: "debug",
          options: {
            file: "logs/app.log",
            frequency: "daily",
            dateFormat: "yyyy-MM-dd",
            size: "5m",
            mkdir: true,
            limit: { count: 3, removeOtherLogFiles: true },
          },
        },
      ],
    });
  });
});
