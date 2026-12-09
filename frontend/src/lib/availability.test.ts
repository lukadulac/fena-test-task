import { describe, expect, it } from "vitest";
import { availabilityBadge, isOrderable } from "./availability";

describe("availability badge", () => {
  it("maps every availability to the agreed label", () => {
    expect(availabilityBadge({ availability: "IN_STOCK", stockLeft: null }).label).toBe("In stock");
    expect(availabilityBadge({ availability: "IN_STOCK", stockLeft: 1 }).label).toBe("Only 1 left");
    expect(availabilityBadge({ availability: "BACKORDER", stockLeft: null }).label).toBe(
      "Made to order – ships when back in stock",
    );
    expect(availabilityBadge({ availability: "OUT_OF_STOCK", stockLeft: null }).label).toBe("Out of stock");
    expect(availabilityBadge({ availability: "NOT_AVAILABLE_IN_REGION", stockLeft: null }).label).toBe(
      "Not available in your region",
    );
  });

  it("only in-stock and backorder products can be added to the cart", () => {
    expect(isOrderable("IN_STOCK")).toBe(true);
    expect(isOrderable("BACKORDER")).toBe(true);
    expect(isOrderable("OUT_OF_STOCK")).toBe(false);
    expect(isOrderable("NOT_AVAILABLE_IN_REGION")).toBe(false);
  });
});
