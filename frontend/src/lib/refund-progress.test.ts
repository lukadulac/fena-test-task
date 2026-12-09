import { describe, expect, it } from "vitest";
import { isRefundTakingLong, refundPollInterval } from "./refund-progress";

const requested = "2026-12-08T15:01:00.000Z";

describe("refund progress", () => {
  it("checks every 2 seconds during the first minute", () => {
    expect(refundPollInterval(requested, "2026-12-08T15:01:01.000Z")).toBe(2_000);
    expect(refundPollInterval(requested, "2026-12-08T15:01:59.000Z")).toBe(2_000);
    expect(isRefundTakingLong(requested, "2026-12-08T15:01:59.000Z")).toBe(false);
  });

  it("after a minute says it is taking longer and keeps checking every 10 seconds", () => {
    expect(isRefundTakingLong(requested, "2026-12-08T15:02:00.000Z")).toBe(true);
    expect(refundPollInterval(requested, "2026-12-08T15:30:00.000Z")).toBe(10_000);
  });

  it("is measured on the server clock, so it survives a reload of the page", () => {
    expect(isRefundTakingLong(requested, "2026-12-08T15:05:00.000Z")).toBe(true);
    expect(isRefundTakingLong(null, "2026-12-08T15:05:00.000Z")).toBe(false);
  });
});
