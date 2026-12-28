import type { MigrationResultSet } from "kysely/migration";
import { loadConfig } from "../config/config.module.js";
import { describeError } from "./core/describe-error.js";
import { createDatabase } from "./database.js";
import { migrateToLatest } from "./migrator.js";

async function runMigrations(): Promise<MigrationResultSet> {
  const db = createDatabase(loadConfig().databaseUrl);
  try {
    return await migrateToLatest(db);
  } finally {
    await db.destroy();
  }
}

function report({ error, results = [] }: MigrationResultSet): void {
  for (const { migrationName, status } of results) {
    console.log(`${migrationName}: ${status}`);
  }
  if (error !== undefined) {
    console.error("Migration failed", describeError(error));
    process.exitCode = 1;
  } else if (results.length === 0) {
    console.log("Nothing to migrate");
  }
}

report(await runMigrations());
