import { config } from "./config";
import { prisma } from "./db";
import { startMaintenanceWorker } from "./jobs/maintenance.worker";
import { createQueues, registerSchedulers } from "./jobs/queues";

const queues = createQueues();
await registerSchedulers(queues);
const workers = [startMaintenanceWorker(queues)];

console.log(`Worker started (env: ${config.NODE_ENV}, queue prefix: ${config.QUEUE_PREFIX})`);

async function shutdown(signal: string) {
  console.log(`${signal} received, finishing running jobs...`);
  await Promise.all(workers.map((worker) => worker.close()));
  await Promise.all(Object.values(queues).map((queue) => queue.close()));
  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
