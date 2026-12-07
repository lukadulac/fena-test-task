import { prisma } from "../db";
import { createQueues } from "../jobs/queues";
import { redriveFailedConfirmations } from "../jobs/redrive-emails";

const queues = createQueues();
try {
  const count = await redriveFailedConfirmations(queues);
  console.log(`Re-queued ${count} failed order confirmation(s).`);
} finally {
  await Promise.all(Object.values(queues).map((queue) => queue.close()));
  await prisma.$disconnect();
}
