import { Module } from "@nestjs/common";
import { ConfigModule } from "./config/config.module.js";
import { DbModule } from "./db/db.module.js";
import { HealthController } from "./health/health.controller.js";
import { ReadyController } from "./health/ready.controller.js";
import { LoggingModule } from "./logging/logging.module.js";

@Module({
  imports: [ConfigModule, LoggingModule, DbModule],
  controllers: [HealthController, ReadyController],
})
export class AppModule {}
