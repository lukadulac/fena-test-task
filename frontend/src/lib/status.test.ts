import { describe, expect, it } from "vitest";
import { orderStatusText, paymentStatusBadge, paymentStatusText } from "./status";

describe("payment status label", () => {
  it("maps every payment status to the agreed label", () => {
    expect(paymentStatusBadge("PENDING").label).toBe("Awaiting payment");
    expect(paymentStatusBadge("PAID").label).toBe("Paid");
    expect(paymentStatusBadge("EXPIRED").label).toBe("Expired – not paid");
    expect(paymentStatusBadge("REFUND_PENDING").label).toBe("Refund in progress");
    expect(paymentStatusBadge("REFUNDED").label).toBe("Refunded");
  });
});

describe("status texts on the order details", () => {
  it("names both statuses, e.g. \"Payment: Refund pending · Order: Confirmed\"", () => {
    expect(paymentStatusText("REFUND_PENDING")).toBe("Refund pending");
    expect(orderStatusText("CONFIRMED")).toBe("Confirmed");
    expect(orderStatusText("CANCELLED")).toBe("Cancelled");
  });
});
