import { AppError } from "./app-error";

// Business-rule errors. Status codes:
//   404 – the thing does not exist
//   422 – the request is valid, but a business rule does not allow it

export class CustomerNotFoundError extends AppError {
  constructor() {
    super(404, "CUSTOMER_NOT_FOUND", "No customer found with this email address");
  }
}

export class ProductNotFoundError extends AppError {
  constructor(productId: string) {
    super(404, "PRODUCT_NOT_FOUND", `Product ${productId} does not exist`);
  }
}

export class ProductNotAvailableInRegionError extends AppError {
  constructor(productName: string) {
    super(422, "PRODUCT_NOT_AVAILABLE_IN_REGION", `${productName} is not available in your region`);
  }
}

export class InsufficientStockError extends AppError {
  constructor(productName: string, available: number) {
    super(422, "INSUFFICIENT_STOCK", `Not enough stock for ${productName} (available: ${Math.max(available, 0)})`);
  }
}

export class CouponNotFoundError extends AppError {
  constructor(code: string) {
    super(422, "COUPON_NOT_FOUND", `Coupon ${code} was not found among your coupons`);
  }
}

export class CouponExpiredError extends AppError {
  constructor(code: string) {
    super(422, "COUPON_EXPIRED", `Coupon ${code} has expired`);
  }
}

export class CouponInUseError extends AppError {
  constructor(code: string) {
    super(422, "COUPON_IN_USE", `Coupon ${code} is already used in an order awaiting payment`);
  }
}

export class CouponNotApplicableError extends AppError {
  constructor(category: string) {
    super(422, "COUPON_NOT_APPLICABLE", `This coupon applies to ${category} only`);
  }
}
