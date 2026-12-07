import { prisma } from "../db";
import { compareProductIds } from "./order.service";

export const EXPIRY_BATCH_SIZE = 100;

export async function expireOverdueOrders(): Promise<number> {
  const overdue = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Order"
    WHERE "paymentStatus" = 'PENDING' AND "expiresAt" <= now()
    ORDER BY "expiresAt"
    LIMIT ${EXPIRY_BATCH_SIZE}`;

  let expiredCount = 0;
  for (const { id } of overdue) {
    try {
      if (await expireOrder(id)) expiredCount++;
    } catch (error) {
      console.error(`Could not expire order ${id}:`, error);
    }
  }
  return expiredCount;
}

async function expireOrder(orderId: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const [claimed] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Order"
      WHERE id = ${orderId} AND "paymentStatus" = 'PENDING' AND "expiresAt" <= now()
      FOR UPDATE SKIP LOCKED`;
    if (!claimed) return false;

    await tx.$executeRaw`
      UPDATE "Order"
      SET "paymentStatus" = 'EXPIRED', "orderStatus" = 'CANCELLED', "expiredAt" = now(), "updatedAt" = now()
      WHERE id = ${orderId} AND "paymentStatus" = 'PENDING'`;

    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });

    for (const item of [...order.items].sort(compareProductIds)) {
      await tx.product.update({ where: { id: item.productId }, data: { inStock: { increment: item.quantity } } });
    }
    await tx.coupon.updateMany({ where: { reservedByOrderId: orderId, expired: false }, data: { reservedByOrderId: null } });
    await tx.customer.update({ where: { id: order.customerId }, data: { abandonedOrdersCount: { increment: 1 } } });

    return true;
  });
}
