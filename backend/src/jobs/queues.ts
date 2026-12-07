import { Queue } from "bullmq";
import { config } from "../config";

export const QUEUE_NAMES = { maintenance: "maintenance" } as const;
export const JOB_NAMES = { expireOrders: "expire-orders" } as const;
export const EXPIRE_ORDERS_EVERY_MS = 15_000;

export function queueOptions() {
  return { connection: { url: config.REDIS_URL, maxRetriesPerRequest: null }, prefix: config.QUEUE_PREFIX };
}

export function createQueues() {
  return { maintenance: new Queue(QUEUE_NAMES.maintenance, queueOptions()) };
}

export async function registerSchedulers(queues: ReturnType<typeof createQueues>) {
  await queues.maintenance.upsertJobScheduler(
    JOB_NAMES.expireOrders,
    { every: EXPIRE_ORDERS_EVERY_MS },
    { name: JOB_NAMES.expireOrders, opts: { removeOnComplete: 100, removeOnFail: 1000 } },
  );
}
