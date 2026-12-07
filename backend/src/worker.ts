import { config } from "./config";
import { prisma } from "./db";
import { createDashboardApp, DASHBOARD_PATH } from "./jobs/dashboard";
import { startEmailWorker } from "./jobs/email.worker";
import { startMaintenanceWorker } from "./jobs/maintenance.worker";
import { createQueues, registerSchedulers } from "./jobs/queues";

const queues = createQueues();
await registerSchedulers(queues);
const workers = [startMaintenanceWorker(queues), startEmailWorker()];

const dashboard = createDashboardApp(queues).listen(config.WORKER_DASHBOARD_PORT, "127.0.0.1");

console.log(`Worker started (env: ${config.NODE_ENV}, queue prefix: ${config.QUEUE_PREFIX})`);
console.log(`Bull Board: http://localhost:${config.WORKER_DASHBOARD_PORT}${DASHBOARD_PATH}`);

async function shutdown(signal: string) {
  console.log(`${signal} received, finishing running jobs...`);
  dashboard.close();
  await Promise.all(workers.map((worker) => worker.close()));
  await Promise.all(Object.values(queues).map((queue) => queue.close()));
  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
