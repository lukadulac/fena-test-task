import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, formatMoney, formatTime, formatVatRate } from "./format";

describe("formatMoney", () => {
  it("formats the worked example in euros", () => {
    expect(formatMoney(103522, "EUR")).toBe("€1,035.22");
  });

  it("formats pounds with pence", () => {
    expect(formatMoney(20519, "GBP")).toBe("£205.19");
  });

  it("formats zero with two decimals", () => {
    expect(formatMoney(0, "GBP")).toBe("£0.00");
  });

  it("formats amounts below one unit", () => {
    expect(formatMoney(5, "EUR")).toBe("€0.05");
  });
});

describe("formatVatRate", () => {
  it("turns basis points into a percentage", () => {
    expect(formatVatRate(2000)).toBe("20%");
    expect(formatVatRate(2300)).toBe("23%");
  });

  it("keeps a fractional rate", () => {
    expect(formatVatRate(1350)).toBe("13.5%");
  });
});

describe("dates", () => {
  const iso = "2026-12-08T14:52:00.000Z";

  it("formats date and time in en-GB, in the given time zone", () => {
    expect(formatDateTime(iso, "UTC")).toBe("8 Dec 2026, 14:52");
  });

  it("formats the date only", () => {
    expect(formatDate(iso, "UTC")).toBe("8 Dec 2026");
  });

  it("formats the time only", () => {
    expect(formatTime(iso, "UTC")).toBe("14:52");
  });
});
