import { prisma } from "../db";
import { ORDER_CONFIRMATION, REFUND_CONFIRMATION } from "../services/order.service";
import { enqueueOrderConfirmation, enqueueRefundConfirmation, type Queues } from "./queues";

const ENQUEUE_BY_TYPE: Record<string, typeof enqueueOrderConfirmation> = {
  [ORDER_CONFIRMATION]: enqueueOrderConfirmation,
  [REFUND_CONFIRMATION]: enqueueRefundConfirmation,
};

export const STUCK_PENDING_AFTER_MS = 15 * 60_000;

export async function redriveFailedEmails(queues: Queues): Promise<number> {
  const candidates = await prisma.notification.findMany({
    where: {
      type: { in: Object.keys(ENQUEUE_BY_TYPE) },
      OR: [{ status: "FAILED" }, { status: "PENDING", createdAt: { lt: new Date(Date.now() - STUCK_PENDING_AFTER_MS) } }],
    },
    orderBy: { createdAt: "asc" },
  });

  let requeued = 0;
  for (const notification of candidates) {
    if (notification.status === "FAILED") {
      const claimed = await prisma.notification.updateMany({
        where: { id: notification.id, status: "FAILED" },
        data: { status: "PENDING" },
      });
      if (claimed.count === 0) continue;
    }

    try {
      const enqueue = ENQUEUE_BY_TYPE[notification.type]!;
      await enqueue(queues, notification.orderId, `${notification.id}-redrive-${Date.now()}`);
      requeued++;
    } catch (error) {
      console.error(`Could not re-queue ${notification.type} ${notification.id}:`, error);
      if (notification.status === "FAILED") {
        await prisma.notification.updateMany({
          where: { id: notification.id, status: "PENDING" },
          data: { status: "FAILED" },
        });
      }
    }
  }
  return requeued;
}
