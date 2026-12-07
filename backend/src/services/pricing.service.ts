import type { ProductCategory } from "@fena/shared";
import { CouponNotApplicableError } from "../errors/domain-errors";

/**
 * Pure pricing rules – no database, no HTTP, no clock. The only place where
 * discount, VAT and rounding are calculated. Used by the quote and (later)
 * by order creation, so the reviewed and charged totals are always the same.
 *
 * All amounts are integer minor units (pence / cents).
 */

export interface PricingLineInput {
  productId: string;
  name: string;
  category: ProductCategory | null;
  /** Price of one unit, excluding VAT, in the order currency. */
  unitPriceMinor: number;
  quantity: number;
}

export interface PricingCoupon {
  code: string;
  percentage: number;
  /** null = applies to every line. */
  category: ProductCategory | null;
}

export interface PricingInput {
  /** Basis points: 2000 = 20%. */
  vatRateBps: number;
  lines: PricingLineInput[];
  coupon: PricingCoupon | null;
}

export interface Amounts {
  netMinor: number;
  discountMinor: number;
  vatMinor: number;
  totalMinor: number;
}

export type PricedLine = PricingLineInput & Amounts;

export interface PricingResult {
  lines: PricedLine[];
  totals: Amounts;
}

/**
 * value × numerator / denominator, rounded half-up, using integers only.
 * floor((2·v·n + d) / 2d) is the same as floor(v·n/d + 0.5), without floats.
 * Inputs are non-negative and small enough to stay within safe integers.
 */
export function mulDivRoundHalfUp(value: number, numerator: number, denominator: number): number {
  return Math.floor((2 * value * numerator + denominator) / (2 * denominator));
}

function couponAppliesTo(coupon: PricingCoupon | null, line: PricingLineInput): boolean {
  if (!coupon) return false;
  return coupon.category === null || coupon.category === line.category;
}

export function priceOrder(input: PricingInput): PricingResult {
  const { coupon, vatRateBps } = input;

  // A category coupon must match at least one line, otherwise it's an error
  // (the customer would otherwise silently get no discount).
  if (coupon?.category && !input.lines.some((line) => line.category === coupon.category)) {
    throw new CouponNotApplicableError(coupon.category);
  }

  const lines = input.lines.map((line): PricedLine => {
    const netMinor = line.unitPriceMinor * line.quantity;
    // Discount is applied BEFORE VAT.
    const discountMinor = coupon && couponAppliesTo(coupon, line) ? mulDivRoundHalfUp(netMinor, coupon.percentage, 100) : 0;
    const taxableMinor = netMinor - discountMinor;
    const vatMinor = mulDivRoundHalfUp(taxableMinor, vatRateBps, 10_000);
    return { ...line, netMinor, discountMinor, vatMinor, totalMinor: taxableMinor + vatMinor };
  });

  // Totals are sums of the already-rounded line values.
  const totals = lines.reduce<Amounts>(
    (sum, line) => ({
      netMinor: sum.netMinor + line.netMinor,
      discountMinor: sum.discountMinor + line.discountMinor,
      vatMinor: sum.vatMinor + line.vatMinor,
      totalMinor: sum.totalMinor + line.totalMinor,
    }),
    { netMinor: 0, discountMinor: 0, vatMinor: 0, totalMinor: 0 },
  );

  return { lines, totals };
}
