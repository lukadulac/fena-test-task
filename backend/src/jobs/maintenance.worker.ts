import { Worker } from "bullmq";
import { expireOverdueOrders } from "../services/expiry.service";
import { JOB_NAMES, QUEUE_NAMES, queueOptions } from "./queues";

export function startMaintenanceWorker() {
  return new Worker(
    QUEUE_NAMES.maintenance,
    async (job) => {
      if (job.name === JOB_NAMES.expireOrders) {
        const expired = await expireOverdueOrders();
        if (expired > 0) console.log(`Expired ${expired} unpaid order(s)`);
        return { expired };
      }
      throw new Error(`Unknown maintenance job: ${job.name}`);
    },
    { ...queueOptions(), concurrency: 1 },
  );
}
