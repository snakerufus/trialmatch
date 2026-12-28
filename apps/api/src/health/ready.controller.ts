import { Controller, Get, Inject, Logger, ServiceUnavailableException } from "@nestjs/common";
import { fromPromise } from "@trialmatch/result";
import { describeError } from "../db/core/describe-error.js";
import { type Database, pingDatabase } from "../db/database.js";
import { DB } from "../db/db.module.js";
import { type Readiness, toReadiness } from "./core/readiness.js";

@Controller("ready")
export class ReadyController {
  private readonly logger = new Logger(ReadyController.name);

  constructor(@Inject(DB) private readonly db: Database) {}

  @Get()
  async check(): Promise<Readiness> {
    const ping = await fromPromise(pingDatabase(this.db), describeError);
    const readiness = toReadiness(ping.ok);
    if (!ping.ok) {
      this.logger.warn("Database check failed", ping.error);
      throw new ServiceUnavailableException(readiness);
    }
    return readiness;
  }
}
