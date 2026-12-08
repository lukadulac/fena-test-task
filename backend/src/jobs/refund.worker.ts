import { UnrecoverableError, Worker } from "bullmq";
import { NoChargeToRefundError } from "../errors/domain-errors";
import { processRefund } from "../services/refund.service";
import { JOB_NAMES, logErrorsOf, QUEUE_NAMES, queueOptions } from "./queues";

export function startRefundWorker() {
  return new Worker<{ orderId: string }>(
    QUEUE_NAMES.refunds,
    async (job) => {
      if (job.name !== JOB_NAMES.processRefund) throw new Error(`Unknown refund job: ${job.name}`);
      const result = await processRefund(job.data.orderId).catch((error: unknown) => {
        if (error instanceof NoChargeToRefundError) throw new UnrecoverableError(error.message);
        throw error;
      });
      console.log(`Refund for ${job.data.orderId}: ${result} (attempt ${job.attemptsMade + 1}/${job.opts.attempts ?? 1})`);
      return { result };
    },
    { ...queueOptions(), concurrency: 5 },
  )
    .on("failed", (job, error) => {
      console.warn(`Refund for ${job?.data.orderId} failed (attempt ${job?.attemptsMade}): ${error.message}`);
    })
    .on("error", logErrorsOf(`Worker ${QUEUE_NAMES.refunds}`));
}
