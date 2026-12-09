import type { Customer, Notification, Order, OrderItem, PaymentAttempt, Prisma } from "@fena/database";
import type { CreateOrderRequest, EmailNotificationInfo, OrderAction, OrderDetails, OrdersListResponse, QuoteLine } from "@fena/shared";
import { config } from "../config";
import { prisma } from "../db";
import { CouponExpiredError, CouponInUseError, InsufficientStockError, OrderNotFoundError } from "../errors/domain-errors";
import { quoteOrder } from "./quote.service";

export const ORDER_LIST_LIMIT = 50;
export const ORDER_CONFIRMATION = "ORDER_CONFIRMATION";
export const REFUND_CONFIRMATION = "REFUND_CONFIRMATION";

export type OrderWithRelations = Order & {
  items: OrderItem[];
  paymentAttempts: PaymentAttempt[];
  notifications: Notification[];
};

export const withRelations = {
  items: { orderBy: { productId: "asc" } },
  paymentAttempts: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
  notifications: { where: { type: { in: [ORDER_CONFIRMATION, REFUND_CONFIRMATION] } } },
} satisfies Prisma.OrderInclude;

export function compareProductIds(a: { productId: string }, b: { productId: string }): number {
  return a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0;
}

export async function placeOrder(customer: Customer, request: CreateOrderRequest): Promise<OrderDetails> {
  const quote = await quoteOrder(customer, request);
  const linesInLockOrder = [...quote.lines].sort(compareProductIds);

  const order = await prisma.$transaction(async (tx) => {
    for (const line of linesInLockOrder) {
      const reserved = await tx.product.updateMany({
        where: {
          id: line.productId,
          OR: [{ inStock: { gte: line.quantity } }, { allowSellingWhenOutOfStock: true }],
        },
        data: { inStock: { decrement: line.quantity } },
      });
      if (reserved.count === 0) {
        const product = await tx.product.findUniqueOrThrow({ where: { id: line.productId } });
        throw new InsufficientStockError(line.productId, line.name, product.inStock);
      }
    }

    const created = await tx.order.create({
      data: {
        customerId: customer.id,
        currency: quote.currency,
        deliveryCountry: quote.deliveryCountry,
        vatRateBps: quote.vatRateBps,
        couponCode: quote.coupon?.code ?? null,
        couponPercentage: quote.coupon?.percentage ?? null,
        couponCategory: quote.coupon?.category ?? null,
        ...quote.totals,
        expiresAt: new Date(Date.now() + config.PAYMENT_WINDOW_MINUTES * 60_000),
        items: {
          create: quote.lines.map((line) => ({
            productId: line.productId,
            productName: line.name,
            productCategory: line.category,
            quantity: line.quantity,
            unitPriceMinor: line.unitPriceMinor,
            netMinor: line.netMinor,
            discountMinor: line.discountMinor,
            vatMinor: line.vatMinor,
            totalMinor: line.totalMinor,
          })),
        },
      },
      include: withRelations,
    });

    if (quote.coupon) {
      const reserved = await tx.coupon.updateMany({
        where: { customerId: customer.id, code: quote.coupon.code, expired: false, reservedByOrderId: null },
        data: { reservedByOrderId: created.id },
      });
      if (reserved.count === 0) {
        const coupon = await tx.coupon.findUniqueOrThrow({
          where: { customerId_code: { customerId: customer.id, code: quote.coupon.code } },
        });
        throw coupon.expired ? new CouponExpiredError(coupon.code) : new CouponInUseError(coupon.code);
      }
    }

    return created;
  });

  return toOrderDetails(order, new Date());
}

export async function getOrder(customer: Customer, orderId: string): Promise<OrderDetails> {
  const order = await prisma.order.findFirst({
    where: { id: orderId, customerId: customer.id },
    include: withRelations,
  });
  if (!order) throw new OrderNotFoundError();
  return toOrderDetails(order, new Date());
}

export async function listOrders(customer: Customer): Promise<OrdersListResponse> {
  const orders = await prisma.order.findMany({
    where: { customerId: customer.id },
    orderBy: [{ createdAt: "desc" }, { number: "desc" }],
    take: ORDER_LIST_LIMIT,
    include: { _count: { select: { items: true } } },
  });
  const now = new Date();

  return {
    serverTime: now.toISOString(),
    orders: orders.map((order) => ({
      id: order.id,
      number: order.number,
      createdAt: order.createdAt.toISOString(),
      paymentStatus: order.paymentStatus,
      orderStatus: order.orderStatus,
      currency: order.currency,
      totalMinor: order.totalMinor,
      itemCount: order._count.items,
      expiresAt: order.expiresAt.toISOString(),
      actions: actionsFor(order, now),
    })),
  };
}

export function actionsFor(order: Pick<Order, "paymentStatus" | "expiresAt">, now: Date): OrderAction[] {
  if (order.paymentStatus === "PENDING" && order.expiresAt > now) return ["PAY"];
  if (order.paymentStatus === "PAID") return ["REQUEST_REFUND"];
  return [];
}

export function toOrderDetails(order: OrderWithRelations, now: Date): OrderDetails {
  return {
    id: order.id,
    number: order.number,
    createdAt: order.createdAt.toISOString(),
    paymentStatus: order.paymentStatus,
    orderStatus: order.orderStatus,
    currency: order.currency,
    deliveryCountry: order.deliveryCountry,
    vatRateBps: order.vatRateBps,
    coupon:
      order.couponCode === null
        ? null
        : { code: order.couponCode, percentage: order.couponPercentage!, category: order.couponCategory },
    lines: order.items.map(
      (item): QuoteLine => ({
        productId: item.productId,
        name: item.productName,
        category: item.productCategory,
        quantity: item.quantity,
        unitPriceMinor: item.unitPriceMinor,
        netMinor: item.netMinor,
        discountMinor: item.discountMinor,
        vatMinor: item.vatMinor,
        totalMinor: item.totalMinor,
      }),
    ),
    totals: {
      netMinor: order.netMinor,
      discountMinor: order.discountMinor,
      vatMinor: order.vatMinor,
      totalMinor: order.totalMinor,
    },
    expiresAt: order.expiresAt.toISOString(),
    serverTime: now.toISOString(),
    paymentAttempts: order.paymentAttempts.map((attempt) => ({
      id: attempt.id,
      status: attempt.status,
      amountMinor: attempt.amountMinor,
      failureReason: attempt.failureReason,
      createdAt: attempt.createdAt.toISOString(),
    })),
    confirmationEmail: emailNotificationOf(order.notifications, ORDER_CONFIRMATION),
    refundRequestedAt: order.refundRequestedAt?.toISOString() ?? null,
    refundedAt: order.refundedAt?.toISOString() ?? null,
    refundEmail: emailNotificationOf(order.notifications, REFUND_CONFIRMATION),
    actions: actionsFor(order, now),
  };
}

function emailNotificationOf(notifications: Notification[], type: string): EmailNotificationInfo | null {
  const notification = notifications.find((candidate) => candidate.type === type);
  if (!notification) return null;
  return { status: notification.status, sentAt: notification.sentAt?.toISOString() ?? null };
}
