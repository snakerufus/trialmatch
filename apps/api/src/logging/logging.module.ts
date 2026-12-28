import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { Module } from "@nestjs/common";
import { LoggerModule, type Params } from "nestjs-pino";
import type { Logger } from "pino";
import { CONFIG } from "../config/config.module.js";
import type { Config } from "../config/core/parse-config.js";
import { buildLogTransport } from "./core/log-transport.js";
import { REDACT_PATHS } from "./core/redact-paths.js";
import { chooseRequestId } from "./core/request-id.js";

const REQUEST_ID_HEADER = "x-request-id";

function toLoggerParams(config: Config): Params {
  const transport = buildLogTransport(config);
  return {
    pinoHttp: {
      level: config.logLevel,
      redact: REDACT_PATHS,
      quietReqLogger: true,
      genReqId: assignRequestId,
      mixin: addLevelName,
      ...(transport && { transport }),
    },
  };
}

// An extra field, because pino refuses to rename "level" itself when it writes to several targets.
function addLevelName(_fields: object, level: number, logger: Logger) {
  return { levelName: logger.levels.labels[level] };
}

function assignRequestId(req: IncomingMessage, res: ServerResponse): string {
  const id = chooseRequestId(req.headers[REQUEST_ID_HEADER], randomUUID);
  res.setHeader(REQUEST_ID_HEADER, id);
  return id;
}

@Module({
  imports: [LoggerModule.forRootAsync({ inject: [CONFIG], useFactory: toLoggerParams })],
})
export class LoggingModule {}
