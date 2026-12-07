import { Worker } from "bullmq";
import { expireOverdueOrders } from "../services/expiry.service";
import { relayOutboxEvents } from "./outbox-relay";
import { JOB_NAMES, logErrorsOf, publishOutboxEvent, QUEUE_NAMES, queueOptions, type Queues } from "./queues";

export function startMaintenanceWorker(queues: Queues) {
  return new Worker(
    QUEUE_NAMES.maintenance,
    async (job) => {
      switch (job.name) {
        case JOB_NAMES.expireOrders: {
          const expired = await expireOverdueOrders();
          if (expired > 0) console.log(`Expired ${expired} unpaid order(s)`);
          return { expired };
        }
        case JOB_NAMES.relayOutbox: {
          const published = await relayOutboxEvents((event) => publishOutboxEvent(queues, event));
          if (published > 0) console.log(`Relayed ${published} outbox event(s)`);
          return { published };
        }
        default:
          throw new Error(`Unknown maintenance job: ${job.name}`);
      }
    },
    { ...queueOptions(), concurrency: 1 },
  ).on("error", logErrorsOf(`Worker ${QUEUE_NAMES.maintenance}`));
}
