import type { Currency, ProductCategory } from "@fena/shared";
import { CouponNotApplicableError } from "../errors/domain-errors";

export interface PricingLineInput {
  productId: string;
  name: string;
  category: ProductCategory | null;
  unitPriceMinor: number;
  quantity: number;
}

export interface PricingCoupon {
  code: string;
  percentage: number;
  category: ProductCategory | null;
}

export interface PricingInput {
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

export function mulDivRoundHalfUp(value: number, numerator: number, denominator: number): number {
  return Math.floor((2 * value * numerator + denominator) / (2 * denominator));
}

export function unitPriceIn(
  prices: { priceGbpMinor: number | null; priceEurMinor: number | null },
  currency: Currency,
): number | null {
  return currency === "GBP" ? prices.priceGbpMinor : prices.priceEurMinor;
}

export function unitPriceInclVat(unitPriceMinor: number, vatRateBps: number): number {
  return unitPriceMinor + mulDivRoundHalfUp(unitPriceMinor, vatRateBps, 10_000);
}

function couponAppliesTo(coupon: PricingCoupon | null, line: PricingLineInput): boolean {
  if (!coupon) return false;
  return coupon.category === null || coupon.category === line.category;
}

export function priceOrder(input: PricingInput): PricingResult {
  const { coupon, vatRateBps } = input;

  if (coupon?.category && !input.lines.some((line) => line.category === coupon.category)) {
    throw new CouponNotApplicableError(coupon.category);
  }

  const lines = input.lines.map((line): PricedLine => {
    const netMinor = line.unitPriceMinor * line.quantity;
    const discountMinor = coupon && couponAppliesTo(coupon, line) ? mulDivRoundHalfUp(netMinor, coupon.percentage, 100) : 0;
    const taxableMinor = netMinor - discountMinor;
    const vatMinor = mulDivRoundHalfUp(taxableMinor, vatRateBps, 10_000);
    return { ...line, netMinor, discountMinor, vatMinor, totalMinor: taxableMinor + vatMinor };
  });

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
