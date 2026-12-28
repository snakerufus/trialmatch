import { Logger } from "@nestjs/common";
import { Kysely, PostgresDialect, sql } from "kysely";
import { Pool } from "pg";
import type { Schema } from "./schema.js";

const CONNECTION_TIMEOUT_MS = 1000;
const PING_TIMEOUT_MS = 1000;

export type Database = Kysely<Schema>;

const logger = new Logger("Database");

export function createDatabase(databaseUrl: string): Database {
  return new Kysely<Schema>({ dialect: new PostgresDialect({ pool: createPool(databaseUrl) }) });
}

function createPool(databaseUrl: string): Pool {
  const pool = new Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
  });
  // An "error" event without a listener ends the process, for example when Postgres stops.
  pool.on("error", (error) => logger.error(error.message));
  // The pool does not listen to a client that is running a query. Nothing to log here:
  // that query rejects with the same error.
  pool.on("connect", (client) => client.on("error", () => {}));
  return pool;
}

export async function pingDatabase(db: Database): Promise<void> {
  await sql`SELECT 1`.execute(db, { signal: AbortSignal.timeout(PING_TIMEOUT_MS) });
}
