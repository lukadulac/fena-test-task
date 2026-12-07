import type { Currency, Customer, PaymentStatus } from "@fena/database";
import type { OrderDetails, PaymentOutcome } from "@fena/shared";
import { prisma } from "../db";
import { OrderExpiredError, OrderNotFoundError, OrderNotPayableError } from "../errors/domain-errors";
import { paymentProvider } from "../providers/payment.provider";
import { toOrderDetails, withRelations } from "./order.service";

interface LockedOrder {
  id: string;
  number: number;
  paymentStatus: PaymentStatus;
  currency: Currency;
  totalMinor: number;
  withinPaymentWindow: boolean;
}

export async function payOrder(customer: Customer, orderId: string, outcome: PaymentOutcome): Promise<OrderDetails> {
  return prisma.$transaction(async (tx) => {
    const [order] = await tx.$queryRaw<LockedOrder[]>`
      SELECT id, number, "paymentStatus", currency, "totalMinor", "expiresAt" > now() AS "withinPaymentWindow"
      FROM "Order"
      WHERE id = ${orderId} AND "customerId" = ${customer.id}
      FOR UPDATE`;

    if (!order) throw new OrderNotFoundError();
    if (order.paymentStatus === "EXPIRED") throw new OrderExpiredError(order.number);
    if (order.paymentStatus !== "PENDING") throw new OrderNotPayableError(order.number);
    if (!order.withinPaymentWindow) throw new OrderExpiredError(order.number);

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
      throw new Error("Successful payments are not implemented yet");
    }

    const updated = await tx.order.findUniqueOrThrow({ where: { id: order.id }, include: withRelations });
    return toOrderDetails(updated, new Date());
  });
}
