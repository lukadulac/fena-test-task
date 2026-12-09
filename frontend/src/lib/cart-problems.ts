import { isApiError } from "./api";

const LINE_PROBLEM_CODES = new Set(["INSUFFICIENT_STOCK", "PRODUCT_NOT_AVAILABLE_IN_REGION"]);

export function lineProblemProductId(error: unknown): string | null {
  if (!isApiError(error) || !LINE_PROBLEM_CODES.has(error.code)) return null;
  const details = error.details as { productId?: unknown } | undefined;
  return typeof details?.productId === "string" ? details.productId : null;
}

export function isCouponProblem(error: unknown): boolean {
  return isApiError(error) && error.code.startsWith("COUPON_");
}
