import { prisma } from "../db";
import { createQueues } from "../jobs/queues";
import { redriveStuckRefunds } from "../jobs/redrive-refunds";

const queues = createQueues();
try {
  const count = await redriveStuckRefunds(queues);
  console.log(`Re-queued ${count} stuck refund(s).`);
} finally {
  await Promise.all(Object.values(queues).map((queue) => queue.close()));
  await prisma.$disconnect();
}
