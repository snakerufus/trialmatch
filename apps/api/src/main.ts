import { NestFactory } from "@nestjs/core";
import { type NestNodeApplication, NodeAdapter } from "@nestjs/platform-node";
import { NativeLogger } from "nestjs-pino";
import { AppModule } from "./app.module.js";
import { CONFIG } from "./config/config.module.js";
import type { Config } from "./config/core/parse-config.js";

async function bootstrap() {
  const app = await NestFactory.create<NestNodeApplication>(AppModule, new NodeAdapter(), {
    bufferLogs: true,
  });
  app.useLogger(app.get(NativeLogger));
  // Exiting through process.exit lets pino flush its worker thread; a signal would cut it off.
  app.enableShutdownHooks([], { useProcessExit: true });
  const { port } = app.get<Config>(CONFIG);
  await app.listen(port);
}
await bootstrap();
