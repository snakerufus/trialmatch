import { NestFactory } from "@nestjs/core";
import { type NestNodeApplication, NodeAdapter } from "@nestjs/platform-node";
import { AppModule } from "./app.module.js";
import { CONFIG } from "./config/config.module.js";
import type { Config } from "./config/core/parse-config.js";

async function bootstrap() {
  const app = await NestFactory.create<NestNodeApplication>(AppModule, new NodeAdapter());
  const { port } = app.get<Config>(CONFIG);
  await app.listen(port);
}
await bootstrap();
