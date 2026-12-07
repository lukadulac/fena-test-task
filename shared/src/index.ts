export const COUNTRIES = ["GB", "IE"] as const;
export type Country = (typeof COUNTRIES)[number];

export const CURRENCIES = ["GBP", "EUR"] as const;
export type Currency = (typeof CURRENCIES)[number];

export const PRODUCT_CATEGORIES = ["furniture", "electronics"] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const PAYMENT_STATUSES = ["PENDING", "PAID", "EXPIRED", "REFUND_PENDING", "REFUNDED"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const ORDER_STATUSES = ["AWAITING_PAYMENT", "CONFIRMED", "CANCELLED", "REFUNDED"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface HealthResponse {
  status: "ok";
}

export * from "./orders";
export * from "./customers";
export * from "./catalog";
