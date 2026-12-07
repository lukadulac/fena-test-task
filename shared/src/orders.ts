import { z } from "zod";
import type { Country, Currency, ProductCategory } from "./index";

/**
 * Identity stand-in for authentication: every customer endpoint reads the
 * customer's email from this header. In production it would be replaced by a
 * token/session without changing the endpoints.
 */
export const CUSTOMER_EMAIL_HEADER = "x-customer-email";

export const customerEmailSchema = z.string().trim().toLowerCase().pipe(z.email());

export const MAX_QUANTITY_PER_LINE = 100;
export const MAX_LINES_PER_ORDER = 50;

/** Body of POST /api/orders/quote (and later POST /api/orders). */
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
  // Codes are matched case-insensitively: trimmed and upper-cased here.
  // An empty field (customer cleared the input) means "no coupon".
  couponCode: z
    .string()
    .trim()
    .toUpperCase()
    .max(50)
    .optional()
    .transform((code) => code || undefined),
});

export type QuoteRequest = z.infer<typeof quoteRequestSchema>;

/** All amounts are integer minor units (pence / cents) in the order currency. */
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
  /** One unit, excluding VAT. */
  unitPriceMinor: number;
}

export interface AppliedCoupon {
  code: string;
  percentage: number;
  category: ProductCategory | null;
}

export interface QuoteResponse {
  currency: Currency;
  deliveryCountry: Country;
  /** Basis points: 2000 = 20%. */
  vatRateBps: number;
  coupon: AppliedCoupon | null;
  lines: QuoteLine[];
  totals: MoneyAmounts;
}
