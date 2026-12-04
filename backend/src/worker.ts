import { config } from "./config";
import { prisma } from "./db";

/**
 * Worker entrypoint – a separate process from the API, same codebase.
 * It will run background jobs (BullMQ): outbox relay, order expiry sweep,
 * confirmation emails and refund processing. Jobs are not implemented yet;
 * for now the process only starts, stays alive and shuts down cleanly.
 */
console.log(`Worker started (env: ${config.NODE_ENV}). No jobs registered yet.`);

// Keeps the process alive until real queue workers are registered.
const keepAlive = setInterval(() => {}, 60_000);

async function shutdown(signal: string) {
  console.log(`${signal} received, shutting down worker...`);
  // Later: await worker.close() for each BullMQ worker so running jobs finish.
  clearInterval(keepAlive);
  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
