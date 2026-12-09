import { describe, expect, it } from "vitest";
import type { OrderDetails } from "@fena/shared";
import { buildTimeline } from "./timeline";

const UTC = "UTC";

function order(overrides: Partial<OrderDetails>): OrderDetails {
  return {
    id: "ord_1",
    number: 12,
    createdAt: "2026-12-05T14:01:00.000Z",
    paymentStatus: "PENDING",
    orderStatus: "AWAITING_PAYMENT",
    currency: "GBP",
    deliveryCountry: "GB",
    vatRateBps: 2000,
    coupon: null,
    lines: [],
    totals: { netMinor: 18999, discountMinor: 1900, vatMinor: 3420, totalMinor: 20519 },
    expiresAt: "2026-12-05T14:11:00.000Z",
    serverTime: "2026-12-05T14:02:00.000Z",
    paymentAttempts: [],
    confirmationEmail: null,
    refundRequestedAt: null,
    refundedAt: null,
    refundEmail: null,
    actions: [],
    ...overrides,
  };
}

const failed = {
  id: "pa_1",
  status: "FAILED" as const,
  amountMinor: 20519,
  failureReason: "Card declined (simulated)",
  createdAt: "2026-12-05T14:03:00.000Z",
};
const succeeded = { id: "pa_2", status: "SUCCEEDED" as const, amountMinor: 20519, failureReason: null, createdAt: "2026-12-05T14:05:00.000Z" };

describe("order timeline", () => {
  it("a paid order: placed, the failed attempt with its reason, then paid with the amount", () => {
    const steps = buildTimeline(order({ paymentStatus: "PAID", orderStatus: "CONFIRMED", paymentAttempts: [failed, succeeded] }), UTC);

    expect(steps.map(({ title, detail }) => [title, detail])).toEqual([
      ["Order placed", "5 Dec 2026, 14:01"],
      ["Payment failed", "Card declined (simulated) · 14:03"],
      ["Paid", "£205.19 · 5 Dec 2026, 14:05"],
    ]);
  });

  it("a refund in progress ends with a pending \"Refunded\" step", () => {
    const steps = buildTimeline(
      order({ paymentStatus: "REFUND_PENDING", paymentAttempts: [succeeded], refundRequestedAt: "2026-12-08T15:01:00.000Z" }),
      UTC,
    );

    expect(steps.slice(-2).map(({ title, detail, tone }) => [title, detail, tone])).toEqual([
      ["Refund requested", "8 Dec 2026, 15:01", "refund"],
      ["Refunded", "Pending", "pending"],
    ]);
  });

  it("a refunded order shows when and how much was returned", () => {
    const steps = buildTimeline(
      order({
        paymentStatus: "REFUNDED",
        paymentAttempts: [succeeded],
        refundRequestedAt: "2026-12-08T15:01:00.000Z",
        refundedAt: "2026-12-08T15:02:00.000Z",
      }),
      UTC,
    );

    expect(steps.at(-1)).toMatchObject({ title: "Refunded", detail: "£205.19 · 8 Dec 2026, 15:02", tone: "refunded" });
  });

  it("an expired order ends at its deadline", () => {
    const steps = buildTimeline(order({ paymentStatus: "EXPIRED", orderStatus: "CANCELLED" }), UTC);

    expect(steps.at(-1)).toMatchObject({ title: "Expired – not paid within 10 minutes", detail: "5 Dec 2026, 14:11" });
  });
});
