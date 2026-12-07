import { prisma } from "../db";
import { ORDER_CONFIRMATION } from "../services/order.service";
import { enqueueOrderConfirmation, type Queues } from "./queues";

export const STUCK_PENDING_AFTER_MS = 15 * 60_000;

export async function redriveFailedConfirmations(queues: Queues): Promise<number> {
  const candidates = await prisma.notification.findMany({
    where: {
      type: ORDER_CONFIRMATION,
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
      await enqueueOrderConfirmation(queues, notification.orderId, `${notification.id}-redrive-${Date.now()}`);
      requeued++;
    } catch (error) {
      console.error(`Could not re-queue order confirmation ${notification.id}:`, error);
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
