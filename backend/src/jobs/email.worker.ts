import { Worker } from "bullmq";
import { JOB_NAMES, logErrorsOf, QUEUE_NAMES, queueOptions } from "./queues";
import { sendOrderConfirmation } from "./send-email.job";

export function startEmailWorker() {
  return new Worker<{ orderId: string }>(
    QUEUE_NAMES.emails,
    async (job) => {
      if (job.name !== JOB_NAMES.sendOrderConfirmation) throw new Error(`Unknown email job: ${job.name}`);
      const attempt = { number: job.attemptsMade + 1, maxAttempts: job.opts.attempts ?? 1 };
      const result = await sendOrderConfirmation(job.data.orderId, attempt);
      console.log(`Order confirmation for ${job.data.orderId}: ${result} (attempt ${attempt.number}/${attempt.maxAttempts})`);
      return { result };
    },
    { ...queueOptions(), concurrency: 5 },
  )
    .on("failed", (job, error) => {
      console.warn(`Order confirmation for ${job?.data.orderId} failed (attempt ${job?.attemptsMade}): ${error.message}`);
    })
    .on("error", logErrorsOf(`Worker ${QUEUE_NAMES.emails}`));
}
