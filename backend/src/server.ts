import { config } from "./config";
import { createApp } from "./app";
import { prisma } from "./db";

const app = createApp();

const server = app.listen(config.API_PORT, () => {
  console.log(`API listening on http://localhost:${config.API_PORT}`);
});

// Graceful shutdown: stop accepting new connections, let in-flight requests
// finish, then exit. Forced exit if it takes too long (e.g. hanging keep-alive).
function shutdown(signal: string) {
  console.log(`${signal} received, shutting down API...`);
  server.close(async () => {
    await prisma.$disconnect();
    console.log("API stopped");
    process.exit(0);
  });
  setTimeout(() => {
    console.error("Forced shutdown after timeout");
    process.exit(1);
  }, 10_000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
