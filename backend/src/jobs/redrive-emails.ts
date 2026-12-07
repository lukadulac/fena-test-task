import { prisma } from "../db";
import { ORDER_CONFIRMATION } from "../services/order.service";
import { enqueueOrderConfirmation, type Queues } from "./queues";

export async function redriveFailedConfirmations(queues: Queues): Promise<number> {
  const failed = await prisma.notification.findMany({
    where: { type: ORDER_CONFIRMATION, status: "FAILED" },
    orderBy: { createdAt: "asc" },
  });

  for (const notification of failed) {
    await enqueueOrderConfirmation(queues, notification.orderId, `${notification.id}-redrive-${Date.now()}`);
    await prisma.notification.updateMany({
      where: { id: notification.id, status: "FAILED" },
      data: { status: "PENDING" },
    });
  }
  return failed.length;
}
