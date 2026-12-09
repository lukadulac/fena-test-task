import type { PaymentStatus } from "@fena/shared";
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
