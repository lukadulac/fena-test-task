import { Queue } from "bullmq";
import type { OutboxEvent } from "@fena/database";
import { config } from "../config";

export const QUEUE_NAMES = { maintenance: "maintenance", emails: "emails", refunds: "refunds" } as const;
export const JOB_NAMES = {
  expireOrders: "expire-orders",
  relayOutbox: "relay-outbox",
  sendOrderConfirmation: "send-order-confirmation",
  sendRefundConfirmation: "send-refund-confirmation",
  processRefund: "process-refund",
} as const;
export const EXPIRE_ORDERS_EVERY_MS = 15_000;
export const RELAY_OUTBOX_EVERY_MS = 2_000;
export const EMAIL_ATTEMPTS = 5;
export const REFUND_ATTEMPTS = 5;

export type Queues = ReturnType<typeof createQueues>;
export type OutboxEventToPublish = Pick<OutboxEvent, "id" | "type" | "orderId">;

export function queueOptions() {
  return { connection: { url: config.REDIS_URL, maxRetriesPerRequest: null }, prefix: config.QUEUE_PREFIX };
}

export function logErrorsOf(label: string) {
  return (error: Error) => console.error(`${label}: ${error.message}`);
}

function createQueue(name: string) {
  const queue = new Queue(name, queueOptions());
  queue.on("error", logErrorsOf(`Queue ${name}`));
  return queue;
}

export function createQueues() {
  return {
    maintenance: createQueue(QUEUE_NAMES.maintenance),
    emails: createQueue(QUEUE_NAMES.emails),
    refunds: createQueue(QUEUE_NAMES.refunds),
  };
}

export async function registerSchedulers(queues: Queues) {
  const keepHistory = { removeOnComplete: 100, removeOnFail: 1000 };
  await queues.maintenance.upsertJobScheduler(
    JOB_NAMES.expireOrders,
    { every: EXPIRE_ORDERS_EVERY_MS },
    { name: JOB_NAMES.expireOrders, opts: keepHistory },
  );
  await queues.maintenance.upsertJobScheduler(
    JOB_NAMES.relayOutbox,
    { every: RELAY_OUTBOX_EVERY_MS },
    { name: JOB_NAMES.relayOutbox, opts: keepHistory },
  );
}

export type EmailJobName = typeof JOB_NAMES.sendOrderConfirmation | typeof JOB_NAMES.sendRefundConfirmation;

export async function enqueueOrderConfirmation(queues: Queues, orderId: string, jobId: string) {
  await enqueueEmail(queues, JOB_NAMES.sendOrderConfirmation, orderId, jobId);
}

export async function enqueueRefundConfirmation(queues: Queues, orderId: string, jobId: string) {
  await enqueueEmail(queues, JOB_NAMES.sendRefundConfirmation, orderId, jobId);
}

async function enqueueEmail(queues: Queues, name: EmailJobName, orderId: string, jobId: string) {
  await queues.emails.add(
    name,
    { orderId },
    {
      jobId,
      attempts: EMAIL_ATTEMPTS,
      backoff: { type: "exponential", delay: config.EMAIL_RETRY_BASE_DELAY_MS },
      removeOnComplete: 1000,
      removeOnFail: false,
    },
  );
}

export async function enqueueRefund(queues: Queues, orderId: string, jobId: string) {
  await queues.refunds.add(
    JOB_NAMES.processRefund,
    { orderId },
    {
      jobId,
      attempts: REFUND_ATTEMPTS,
      backoff: { type: "exponential", delay: config.REFUND_RETRY_BASE_DELAY_MS },
      removeOnComplete: 1000,
      removeOnFail: false,
    },
  );
}

export async function publishOutboxEvent(queues: Queues, event: OutboxEventToPublish) {
  switch (event.type) {
    case "ORDER_PAID":
      await enqueueOrderConfirmation(queues, event.orderId, event.id);
      return;
    case "REFUND_REQUESTED":
      await enqueueRefund(queues, event.orderId, event.id);
      return;
    case "ORDER_REFUNDED":
      await enqueueRefundConfirmation(queues, event.orderId, event.id);
      return;
    default:
      throw new Error(`No queue for outbox event type ${event.type}`);
  }
}
