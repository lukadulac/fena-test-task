import { z } from "zod";
import type { Country, Currency, OrderStatus, PaymentStatus, ProductCategory } from "./index";

export const CUSTOMER_EMAIL_HEADER = "x-customer-email";

export const customerEmailSchema = z.string().trim().toLowerCase().pipe(z.email());

export const MAX_QUANTITY_PER_LINE = 100;
export const MAX_LINES_PER_ORDER = 50;

export const quoteRequestSchema = z.strictObject({
  items: z
    .array(
      z.strictObject({
        productId: z.string().min(1),
        quantity: z.number().int().min(1).max(MAX_QUANTITY_PER_LINE),
      }),
    )
    .min(1, "The order must contain at least one product")
    .max(MAX_LINES_PER_ORDER)
    .refine((items) => new Set(items.map((item) => item.productId)).size === items.length, {
      message: "Each product may appear only once; change its quantity instead",
    }),
  couponCode: z
    .string()
    .trim()
    .toUpperCase()
    .max(50)
    .optional()
    .transform((code) => code || undefined),
});

export type QuoteRequest = z.infer<typeof quoteRequestSchema>;
export type QuoteRequestInput = z.input<typeof quoteRequestSchema>;

export interface MoneyAmounts {
  netMinor: number;
  discountMinor: number;
  vatMinor: number;
  totalMinor: number;
}

export interface QuoteLine extends MoneyAmounts {
  productId: string;
  name: string;
  category: ProductCategory | null;
  quantity: number;
  unitPriceMinor: number;
}

export interface CouponInfo {
  code: string;
  percentage: number;
  category: ProductCategory | null;
}

export interface QuoteResponse {
  currency: Currency;
  deliveryCountry: Country;
  vatRateBps: number;
  coupon: CouponInfo | null;
  lines: QuoteLine[];
  totals: MoneyAmounts;
}

export const createOrderRequestSchema = quoteRequestSchema;
export type CreateOrderRequest = QuoteRequest;

export const ORDER_ACTIONS = ["PAY", "REQUEST_REFUND"] as const;
export type OrderAction = (typeof ORDER_ACTIONS)[number];

export interface PaymentAttemptInfo {
  id: string;
  status: "SUCCEEDED" | "FAILED";
  amountMinor: number;
  failureReason: string | null;
  createdAt: string;
}

export const NOTIFICATION_STATUSES = ["PENDING", "SENT", "FAILED"] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];

export interface EmailNotificationInfo {
  status: NotificationStatus;
  sentAt: string | null;
}

export interface OrderDetails {
  id: string;
  number: number;
  createdAt: string;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  currency: Currency;
  deliveryCountry: Country;
  vatRateBps: number;
  coupon: CouponInfo | null;
  lines: QuoteLine[];
  totals: MoneyAmounts;
  expiresAt: string;
  serverTime: string;
  paymentAttempts: PaymentAttemptInfo[];
  confirmationEmail: EmailNotificationInfo | null;
  refundRequestedAt: string | null;
  refundedAt: string | null;
  refundEmail: EmailNotificationInfo | null;
  actions: OrderAction[];
}

export interface OrderSummary {
  id: string;
  number: number;
  createdAt: string;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  currency: Currency;
  totalMinor: number;
  itemCount: number;
  expiresAt: string;
  actions: OrderAction[];
}

export interface OrdersListResponse {
  serverTime: string;
  orders: OrderSummary[];
}

export const PAYMENT_OUTCOMES = ["SUCCESS", "FAILURE"] as const;
export type PaymentOutcome = (typeof PAYMENT_OUTCOMES)[number];

export const paymentRequestSchema = z.strictObject({
  outcome: z.enum(PAYMENT_OUTCOMES),
});

export type PaymentRequest = z.infer<typeof paymentRequestSchema>;
