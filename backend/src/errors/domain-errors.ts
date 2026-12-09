import { AppError } from "./app-error";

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
  constructor(productId: string, productName: string) {
    super(422, "PRODUCT_NOT_AVAILABLE_IN_REGION", `${productName} is not available in your region`, { productId });
  }
}

export class InsufficientStockError extends AppError {
  constructor(productId: string, productName: string, available: number) {
    super(
      422,
      "INSUFFICIENT_STOCK",
      `Not enough stock for ${productName} (available: ${Math.max(available, 0)})`,
      { productId },
    );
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

export class OrderNotFoundError extends AppError {
  constructor() {
    super(404, "ORDER_NOT_FOUND", "Order not found");
  }
}

export class OrderExpiredError extends AppError {
  constructor(orderNumber: number) {
    super(
      422,
      "ORDER_EXPIRED",
      `The payment window for order #${orderNumber} has closed. Please place a new order.`,
    );
  }
}

export class OrderNotPayableError extends AppError {
  constructor(orderNumber: number) {
    super(422, "ORDER_NOT_PAYABLE", `Order #${orderNumber} has already been paid`);
  }
}

export class OrderNotRefundableError extends AppError {
  constructor(orderNumber: number) {
    super(422, "ORDER_NOT_REFUNDABLE", `Order #${orderNumber} cannot be refunded`);
  }
}

export class NoChargeToRefundError extends Error {
  constructor(orderId: string) {
    super(`Order ${orderId} has no successful payment to refund`);
  }
}
