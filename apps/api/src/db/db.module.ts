import { Global, Inject, Module, type OnApplicationShutdown } from "@nestjs/common";
import { CONFIG } from "../config/config.module.js";
import type { Config } from "../config/core/parse-config.js";
import { createDatabase, type Database } from "./database.js";

export const DB = Symbol("DB");

@Global()
@Module({
  providers: [
    {
      provide: DB,
      inject: [CONFIG],
      useFactory: ({ databaseUrl }: Config) => createDatabase(databaseUrl),
    },
  ],
  exports: [DB],
})
export class DbModule implements OnApplicationShutdown {
  constructor(@Inject(DB) private readonly db: Database) {}

  // Nest calls this hook after the HTTP server has closed, so no request loses its connection.
  async onApplicationShutdown(): Promise<void> {
    await this.db.destroy();
  }
}
