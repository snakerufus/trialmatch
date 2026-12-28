import { promises as fs } from "node:fs";
import path from "node:path";
import { FileMigrationProvider, type MigrationResultSet, Migrator } from "kysely/migration";
import type { Database } from "./database.js";

// The same folder from src/db and from dist/db.
const MIGRATION_FOLDER = path.join(import.meta.dirname, "../../migrations");

export function migrateToLatest(db: Database): Promise<MigrationResultSet> {
  const provider = new FileMigrationProvider({ fs, path, migrationFolder: MIGRATION_FOLDER });
  return new Migrator({ db, provider }).migrateToLatest();
}
