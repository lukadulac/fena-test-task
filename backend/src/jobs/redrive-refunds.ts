import { prisma } from "../db";
import { enqueueRefund, type Queues } from "./queues";

export const STUCK_REFUND_AFTER_MS = 15 * 60_000;
export const REDRIVE_REFUNDS_BATCH_SIZE = 100;

export async function redriveStuckRefunds(queues: Queues): Promise<number> {
  const stuck = await prisma.order.findMany({
    where: {
      paymentStatus: "REFUND_PENDING",
      refundRequestedAt: { lt: new Date(Date.now() - STUCK_REFUND_AFTER_MS) },
    },
    select: { id: true },
    orderBy: { refundRequestedAt: "asc" },
    take: REDRIVE_REFUNDS_BATCH_SIZE,
  });

  let requeued = 0;
  for (const order of stuck) {
    try {
      await enqueueRefund(queues, order.id, `${order.id}-redrive-${Date.now()}`);
      requeued++;
    } catch (error) {
      console.error(`Could not re-queue refund for order ${order.id}:`, error);
    }
  }
  return requeued;
}
