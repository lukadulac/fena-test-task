import type { Currency, Customer, PaymentStatus } from "@fena/database";
import type { OrderDetails } from "@fena/shared";
import { prisma } from "../db";
import { NoChargeToRefundError, OrderNotFoundError, OrderNotRefundableError } from "../errors/domain-errors";
import { paymentProvider } from "../providers/payment.provider";
import { compareProductIds, REFUND_CONFIRMATION, toOrderDetails, withRelations } from "./order.service";

interface LockedOrderForRefund {
  id: string;
  number: number;
  paymentStatus: PaymentStatus;
  databaseNow: Date;
}

export async function requestRefund(customer: Customer, orderId: string): Promise<OrderDetails> {
  return prisma.$transaction(async (tx) => {
    const [order] = await tx.$queryRaw<LockedOrderForRefund[]>`
      SELECT id, number, "paymentStatus", now() AS "databaseNow"
      FROM "Order"
      WHERE id = ${orderId} AND "customerId" = ${customer.id}
      FOR UPDATE`;

    if (!order) throw new OrderNotFoundError();
    if (order.paymentStatus !== "PAID") throw new OrderNotRefundableError(order.number);

    const requested = await tx.order.updateMany({
      where: { id: order.id, paymentStatus: "PAID" },
      data: { paymentStatus: "REFUND_PENDING", refundRequestedAt: order.databaseNow },
    });
    if (requested.count !== 1) throw new OrderNotRefundableError(order.number);
    await tx.outboxEvent.create({ data: { type: "REFUND_REQUESTED", orderId: order.id } });

    const updated = await tx.order.findUniqueOrThrow({ where: { id: order.id }, include: withRelations });
    return toOrderDetails(updated, new Date());
  });
}

interface LockedOrderToRefund {
  id: string;
  customerId: string;
  paymentStatus: PaymentStatus;
  currency: Currency;
  totalMinor: number;
  databaseNow: Date;
}

export async function processRefund(orderId: string): Promise<"REFUNDED" | "SKIPPED"> {
  return prisma.$transaction(async (tx) => {
    const [order] = await tx.$queryRaw<LockedOrderToRefund[]>`
      SELECT id, "customerId", "paymentStatus", currency, "totalMinor", now() AS "databaseNow"
      FROM "Order"
      WHERE id = ${orderId}
      FOR UPDATE`;
    if (!order || order.paymentStatus !== "REFUND_PENDING") return "SKIPPED";

    const charge = await tx.paymentAttempt.findFirst({ where: { orderId: order.id, status: "SUCCEEDED" } });
    if (!charge?.providerReference) throw new NoChargeToRefundError(order.id);
    const { refundReference } = await paymentProvider.refund({
      orderId: order.id,
      providerReference: charge.providerReference,
      amountMinor: order.totalMinor,
      currency: order.currency,
    });

    const refunded = await tx.order.updateMany({
      where: { id: order.id, paymentStatus: "REFUND_PENDING" },
      data: { paymentStatus: "REFUNDED", orderStatus: "REFUNDED", refundedAt: order.databaseNow, refundReference },
    });
    if (refunded.count !== 1) throw new Error(`Order ${order.id} changed while being refunded`);

    const items = await tx.orderItem.findMany({ where: { orderId: order.id } });
    for (const item of items.sort(compareProductIds)) {
      await tx.product.update({ where: { id: item.productId }, data: { inStock: { increment: item.quantity } } });
    }
    await tx.customer.update({ where: { id: order.customerId }, data: { completedOrdersCount: { decrement: 1 } } });
    await tx.outboxEvent.create({ data: { type: "ORDER_REFUNDED", orderId: order.id } });
    await tx.notification.create({ data: { type: REFUND_CONFIRMATION, orderId: order.id } });

    return "REFUNDED";
  });
}
