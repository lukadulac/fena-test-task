import { Worker } from "bullmq";
import { JOB_NAMES, logErrorsOf, QUEUE_NAMES, queueOptions } from "./queues";
import { type Attempt, sendOrderConfirmation, sendRefundConfirmation, type SendResult } from "./send-email.job";

const SENDERS: Record<string, (orderId: string, attempt: Attempt) => Promise<SendResult>> = {
  [JOB_NAMES.sendOrderConfirmation]: sendOrderConfirmation,
  [JOB_NAMES.sendRefundConfirmation]: sendRefundConfirmation,
};

export function startEmailWorker() {
  return new Worker<{ orderId: string }>(
    QUEUE_NAMES.emails,
    async (job) => {
      const send = SENDERS[job.name];
      if (!send) throw new Error(`Unknown email job: ${job.name}`);
      const attempt = { number: job.attemptsMade + 1, maxAttempts: job.opts.attempts ?? 1 };
      const result = await send(job.data.orderId, attempt);
      console.log(`${job.name} for ${job.data.orderId}: ${result} (attempt ${attempt.number}/${attempt.maxAttempts})`);
      return { result };
    },
    { ...queueOptions(), concurrency: 5 },
  )
    .on("failed", (job, error) => {
      console.warn(`${job?.name} for ${job?.data.orderId} failed (attempt ${job?.attemptsMade}): ${error.message}`);
    })
    .on("error", logErrorsOf(`Worker ${QUEUE_NAMES.emails}`));
}
