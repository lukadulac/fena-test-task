import { prisma } from "../db";
import { createQueues } from "../jobs/queues";
import { redriveFailedEmails } from "../jobs/redrive-emails";

const queues = createQueues();
try {
  const count = await redriveFailedEmails(queues);
  console.log(`Re-queued ${count} failed or stuck email(s) (order and refund confirmations).`);
} finally {
  await Promise.all(Object.values(queues).map((queue) => queue.close()));
  await prisma.$disconnect();
}
