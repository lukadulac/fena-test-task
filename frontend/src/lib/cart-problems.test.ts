import { describe, expect, it } from "vitest";
import { ApiError } from "./api";
import { isCouponProblem, lineProblemProductId } from "./cart-problems";

describe("cart problems", () => {
  it("a stock or region problem points at the cart line of its product", () => {
    expect(lineProblemProductId(new ApiError(422, "INSUFFICIENT_STOCK", "Not enough stock", { productId: "prd_004" }))).toBe(
      "prd_004",
    );
    expect(
      lineProblemProductId(new ApiError(422, "PRODUCT_NOT_AVAILABLE_IN_REGION", "Not available", { productId: "prd_005" })),
    ).toBe("prd_005");
  });

  it("other errors, or a line error without a product id, belong to no line", () => {
    expect(lineProblemProductId(new ApiError(422, "COUPON_EXPIRED", "Expired"))).toBeNull();
    expect(lineProblemProductId(new ApiError(404, "PRODUCT_NOT_FOUND", "Gone", { productId: "prd_999" }))).toBeNull();
    expect(lineProblemProductId(new ApiError(422, "INSUFFICIENT_STOCK", "Not enough stock"))).toBeNull();
    expect(lineProblemProductId(new Error("boom"))).toBeNull();
  });

  it("recognises every coupon error", () => {
    for (const code of ["COUPON_NOT_FOUND", "COUPON_EXPIRED", "COUPON_IN_USE", "COUPON_NOT_APPLICABLE"]) {
      expect(isCouponProblem(new ApiError(422, code, "x"))).toBe(true);
    }
    expect(isCouponProblem(new ApiError(503, "TRY_AGAIN", "x"))).toBe(false);
  });
});
