import type { INestApplication } from "@nestjs/common";
import { NodeAdapter } from "@nestjs/platform-node";
import { Test } from "@nestjs/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module.js";
import { CONFIG } from "../src/config/config.module.js";
import type { Config } from "../src/config/core/parse-config.js";
import { startPostgres, type TestPostgres } from "./postgres.js";

let postgres: TestPostgres;
let app: INestApplication;

beforeAll(async () => {
  postgres = await startPostgres();
  app = await startApp(postgres.databaseUrl);
});

afterAll(async () => {
  await app?.close();
  await postgres?.stop();
});

async function startApp(databaseUrl: string): Promise<INestApplication> {
  const config: Config = {
    nodeEnv: "test",
    port: 0,
    logLevel: "silent",
    logFile: null,
    databaseUrl,
  };
  const testingModule = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(CONFIG)
    .useValue(config)
    .compile();
  // Without an adapter Nest looks for Express, which is not installed.
  const nestApp = testingModule.createNestApplication(new NodeAdapter());
  await nestApp.listen(config.port);
  return nestApp;
}

async function getReady(): Promise<{ status: number; body: unknown }> {
  const response = await fetch(`${await app.getUrl()}/ready`);
  return { status: response.status, body: await response.json() };
}

describe("GET /ready", () => {
  it("answers 200 while Postgres is up and 503 after it stops", async () => {
    expect(await getReady()).toEqual({
      status: 200,
      body: { status: "ok", checks: { database: "up" } },
    });

    await postgres.stop();

    expect(await getReady()).toEqual({
      status: 503,
      body: { status: "unavailable", checks: { database: "down" } },
    });
  });
});
