import type { OrderStatus, PaymentStatus } from "@fena/shared";
import type { BadgeTone } from "./availability";

const labels: Record<PaymentStatus, { label: string; tone: BadgeTone }> = {
  PENDING: { label: "Awaiting payment", tone: "warning" },
  PAID: { label: "Paid", tone: "success" },
  EXPIRED: { label: "Expired – not paid", tone: "neutral" },
  REFUND_PENDING: { label: "Refund in progress", tone: "info" },
  REFUNDED: { label: "Refunded", tone: "purple" },
};

export function paymentStatusBadge(status: PaymentStatus): { label: string; tone: BadgeTone } {
  return labels[status];
}

const paymentTexts: Record<PaymentStatus, string> = {
  PENDING: "Pending",
  PAID: "Paid",
  EXPIRED: "Expired",
  REFUND_PENDING: "Refund pending",
  REFUNDED: "Refunded",
};

const orderTexts: Record<OrderStatus, string> = {
  AWAITING_PAYMENT: "Awaiting payment",
  CONFIRMED: "Confirmed",
  CANCELLED: "Cancelled",
  REFUNDED: "Refunded",
};

export function paymentStatusText(status: PaymentStatus): string {
  return paymentTexts[status];
}

export function orderStatusText(status: OrderStatus): string {
  return orderTexts[status];
}
