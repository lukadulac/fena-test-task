import type { OrderDetails } from "@fena/shared";
import { formatDateTime, formatMoney, formatTime } from "./format";

export type TimelineTone = "placed" | "failed" | "paid" | "refund" | "pending" | "refunded" | "expired";

export interface TimelineStep {
  key: string;
  tone: TimelineTone;
  title: string;
  detail: string;
}

export function buildTimeline(order: OrderDetails, timeZone?: string): TimelineStep[] {
  const total = formatMoney(order.totals.totalMinor, order.currency);
  const steps: TimelineStep[] = [
    { key: "placed", tone: "placed", title: "Order placed", detail: formatDateTime(order.createdAt, timeZone) },
  ];

  for (const attempt of order.paymentAttempts) {
    steps.push(
      attempt.status === "FAILED"
        ? {
            key: attempt.id,
            tone: "failed",
            title: "Payment failed",
            detail: `${attempt.failureReason ?? "Declined"} · ${formatTime(attempt.createdAt, timeZone)}`,
          }
        : {
            key: attempt.id,
            tone: "paid",
            title: "Paid",
            detail: `${formatMoney(attempt.amountMinor, order.currency)} · ${formatDateTime(attempt.createdAt, timeZone)}`,
          },
    );
  }

  if (order.paymentStatus === "EXPIRED") {
    const minutes = Math.round((Date.parse(order.expiresAt) - Date.parse(order.createdAt)) / 60_000);
    steps.push({
      key: "expired",
      tone: "expired",
      title: `Expired – not paid within ${minutes} ${minutes === 1 ? "minute" : "minutes"}`,
      detail: formatDateTime(order.expiresAt, timeZone),
    });
  }

  if (order.refundRequestedAt) {
    steps.push({
      key: "refund-requested",
      tone: "refund",
      title: "Refund requested",
      detail: formatDateTime(order.refundRequestedAt, timeZone),
    });
  }

  if (order.refundedAt) {
    steps.push({
      key: "refunded",
      tone: "refunded",
      title: "Refunded",
      detail: `${total} · ${formatDateTime(order.refundedAt, timeZone)}`,
    });
  } else if (order.paymentStatus === "REFUND_PENDING") {
    steps.push({ key: "refunded", tone: "pending", title: "Refunded", detail: "Pending" });
  }

  return steps;
}
