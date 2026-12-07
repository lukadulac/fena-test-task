import type { Currency, Customer, PaymentStatus } from "@fena/database";
import type { OrderDetails, PaymentOutcome } from "@fena/shared";
import { prisma } from "../db";
import { OrderExpiredError, OrderNotFoundError, OrderNotPayableError } from "../errors/domain-errors";
import { paymentProvider } from "../providers/payment.provider";
import { ORDER_CONFIRMATION, toOrderDetails, withRelations } from "./order.service";

interface LockedOrder {
  id: string;
  number: number;
  paymentStatus: PaymentStatus;
  currency: Currency;
  totalMinor: number;
  expiresAt: Date;
  databaseNow: Date;
}

export async function payOrder(customer: Customer, orderId: string, outcome: PaymentOutcome): Promise<OrderDetails> {
  return prisma.$transaction(async (tx) => {
    const [order] = await tx.$queryRaw<LockedOrder[]>`
      SELECT id, number, "paymentStatus", currency, "totalMinor", "expiresAt", now() AS "databaseNow"
      FROM "Order"
      WHERE id = ${orderId} AND "customerId" = ${customer.id}
      FOR UPDATE`;

    if (!order) throw new OrderNotFoundError();
    if (order.paymentStatus === "EXPIRED") throw new OrderExpiredError(order.number);
    if (order.paymentStatus !== "PENDING") throw new OrderNotPayableError(order.number);
    if (order.expiresAt <= order.databaseNow) throw new OrderExpiredError(order.number);

    const result = await paymentProvider.charge({
      orderId: order.id,
      amountMinor: order.totalMinor,
      currency: order.currency,
      outcome,
    });

    if (result.status === "FAILED") {
      await tx.paymentAttempt.create({
        data: { orderId: order.id, status: "FAILED", amountMinor: order.totalMinor, failureReason: result.failureReason },
      });
    } else {
      const confirmed = await tx.order.updateMany({
        where: { id: order.id, paymentStatus: "PENDING", expiresAt: { gt: order.databaseNow } },
        data: { paymentStatus: "PAID", orderStatus: "CONFIRMED", paidAt: order.databaseNow },
      });
      if (confirmed.count !== 1) throw new OrderNotPayableError(order.number);
      await tx.paymentAttempt.create({
        data: {
          orderId: order.id,
          status: "SUCCEEDED",
          amountMinor: order.totalMinor,
          providerReference: result.providerReference,
        },
      });
      await tx.coupon.updateMany({ where: { reservedByOrderId: order.id }, data: { expired: true } });
      await tx.customer.update({ where: { id: customer.id }, data: { completedOrdersCount: { increment: 1 } } });
      await tx.outboxEvent.create({ data: { type: "ORDER_PAID", orderId: order.id } });
      await tx.notification.create({ data: { type: ORDER_CONFIRMATION, orderId: order.id } });
    }

    const updated = await tx.order.findUniqueOrThrow({ where: { id: order.id }, include: withRelations });
    return toOrderDetails(updated, new Date());
  });
}
