import { readFile } from "node:fs/promises";
import path from "node:path";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { createDatabase } from "../src/db/database.js";
import { migrateToLatest } from "../src/db/migrator.js";

const COMPOSE_FILE = path.join(import.meta.dirname, "../../../docker-compose.yml");
const POSTGRES_IMAGE = /^\s*image:\s*(pgvector\/pgvector:\S+)\s*$/m;

export type TestPostgres = Readonly<{ databaseUrl: string; stop: () => Promise<void> }>;

/** Call it once per test file. Testcontainers removes the container if the tests never stop it. */
export async function startPostgres(): Promise<TestPostgres> {
  const container = await new PostgreSqlContainer(await readPostgresImage()).start();
  const databaseUrl = container.getConnectionUri();
  await migrate(databaseUrl);
  return {
    databaseUrl,
    stop: async () => {
      await container.stop();
    },
  };
}

async function readPostgresImage(): Promise<string> {
  const image = POSTGRES_IMAGE.exec(await readFile(COMPOSE_FILE, "utf8"))?.[1];
  if (image === undefined) throw new Error(`No pgvector image in ${COMPOSE_FILE}`);
  return image;
}

async function migrate(databaseUrl: string): Promise<void> {
  const db = createDatabase(databaseUrl);
  try {
    // Kysely returns a migration error instead of throwing it.
    const { error } = await migrateToLatest(db);
    if (error !== undefined) throw new Error("Migration failed", { cause: error });
  } finally {
    await db.destroy();
  }
}
