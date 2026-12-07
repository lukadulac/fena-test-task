import { describe, expect, it } from "vitest";
import { priceOrder, unitPriceInclVat, unitPriceIn, type PricingInput, type PricingLineInput } from "../src/services/pricing.service";
import { CouponNotApplicableError } from "../src/errors/domain-errors";
import { VAT_RATES_BPS } from "../src/vat-rates";

const table: PricingLineInput = {
  productId: "prd_001",
  name: "Oak Dining Table",
  category: "furniture",
  unitPriceMinor: 64900,
  quantity: 1,
};
const headphones: PricingLineInput = {
  productId: "prd_003",
  name: "Noise-Cancelling Headphones",
  category: "electronics",
  unitPriceMinor: 28999,
  quantity: 1,
};
const tote: PricingLineInput = {
  productId: "prd_009",
  name: "Cotton Tote Bag",
  category: null,
  unitPriceMinor: 1199,
  quantity: 1,
};

function line(overrides: Partial<PricingLineInput>): PricingLineInput {
  return { ...table, ...overrides };
}

describe("priceOrder", () => {
  it("matches the agreed worked example (Aoife, IE, EUR, HOME15 furniture coupon)", () => {
    const result = priceOrder({
      vatRateBps: VAT_RATES_BPS.IE,
      lines: [table, headphones],
      coupon: { code: "HOME15", percentage: 15, category: "furniture" },
    });

    expect(result.lines).toMatchObject([
      { productId: "prd_001", netMinor: 64900, discountMinor: 9735, vatMinor: 12688, totalMinor: 67853 },
      { productId: "prd_003", netMinor: 28999, discountMinor: 0, vatMinor: 6670, totalMinor: 35669 },
    ]);
    expect(result.totals).toEqual({ netMinor: 93899, discountMinor: 9735, vatMinor: 19358, totalMinor: 103522 });
  });

  it("applies the delivery country's VAT rate: GB 20%, IE 23%", () => {
    const input = (vatRateBps: number): PricingInput => ({ vatRateBps, lines: [headphones], coupon: null });

    expect(priceOrder(input(VAT_RATES_BPS.GB)).totals).toEqual({
      netMinor: 28999,
      discountMinor: 0,
      vatMinor: 5800,
      totalMinor: 34799,
    });
    expect(priceOrder(input(VAT_RATES_BPS.IE)).totals.vatMinor).toBe(6670);
  });

  it("multiplies by quantity before discount and VAT", () => {
    const result = priceOrder({
      vatRateBps: 2000,
      lines: [line({ unitPriceMinor: 1000, quantity: 3 })],
      coupon: { code: "WELCOME10", percentage: 10, category: null },
    });

    expect(result.lines[0]).toMatchObject({ netMinor: 3000, discountMinor: 300, vatMinor: 540, totalMinor: 3240 });
  });

  it("without a coupon, no line is discounted", () => {
    const result = priceOrder({ vatRateBps: 2000, lines: [table, tote], coupon: null });

    expect(result.lines.map((l) => l.discountMinor)).toEqual([0, 0]);
    expect(result.totals.discountMinor).toBe(0);
  });

  it("a coupon without a category discounts every line, including products without a category", () => {
    const result = priceOrder({
      vatRateBps: 2300,
      lines: [table, headphones, tote],
      coupon: { code: "WELCOME10", percentage: 10, category: null },
    });

    expect(result.lines.map((l) => l.discountMinor)).toEqual([6490, 2900, 120]);
  });

  it("a category coupon discounts only lines of that category, never category-less products", () => {
    const result = priceOrder({
      vatRateBps: 2300,
      lines: [table, headphones, tote],
      coupon: { code: "TECH20", percentage: 20, category: "electronics" },
    });

    expect(result.lines.map((l) => l.discountMinor)).toEqual([0, 5800, 0]);
  });

  it("rejects a category coupon that matches no line, with a clear message", () => {
    const run = () =>
      priceOrder({
        vatRateBps: 2300,
        lines: [headphones, tote],
        coupon: { code: "HOME15", percentage: 15, category: "furniture" },
      });

    expect(run).toThrow(CouponNotApplicableError);
    expect(run).toThrow("This coupon applies to furniture only");
  });

  it("rounds discount half-up at exactly .5 (15% of 1110 = 166.5 → 167)", () => {
    const result = priceOrder({
      vatRateBps: 0,
      lines: [line({ unitPriceMinor: 1110 })],
      coupon: { code: "X", percentage: 15, category: null },
    });

    expect(result.lines[0]?.discountMinor).toBe(167);
  });

  it("rounds VAT half-up at exactly .5 (23% of 50 = 11.5 → 12)", () => {
    const result = priceOrder({ vatRateBps: 2300, lines: [line({ unitPriceMinor: 50 })], coupon: null });

    expect(result.lines[0]?.vatMinor).toBe(12);
  });

  it("rounds odd prices per line (Gift Card Sleeve 333 GBP / 417 EUR)", () => {
    const gbp = priceOrder({
      vatRateBps: VAT_RATES_BPS.GB,
      lines: [line({ unitPriceMinor: 333, category: null })],
      coupon: { code: "WELCOME10", percentage: 10, category: null },
    });
    expect(gbp.lines[0]).toMatchObject({ discountMinor: 33, vatMinor: 60, totalMinor: 360 });

    const eur = priceOrder({ vatRateBps: VAT_RATES_BPS.IE, lines: [line({ unitPriceMinor: 417 })], coupon: null });
    expect(eur.lines[0]).toMatchObject({ vatMinor: 96, totalMinor: 513 });
  });

  it("order totals are the sums of the rounded line values", () => {
    const result = priceOrder({
      vatRateBps: 2000,
      lines: [line({ productId: "a", unitPriceMinor: 3 }), line({ productId: "b", unitPriceMinor: 3 }), line({ productId: "c", unitPriceMinor: 3 })],
      coupon: null,
    });

    expect(result.lines.map((l) => l.vatMinor)).toEqual([1, 1, 1]);
    expect(result.totals).toEqual({ netMinor: 9, discountMinor: 0, vatMinor: 3, totalMinor: 12 });
  });
});

describe("unitPriceInclVat (catalog price per unit)", () => {
  it("adds VAT rounded half-up, like a one-unit line without a coupon", () => {
    expect(unitPriceInclVat(333, VAT_RATES_BPS.GB)).toBe(400);
    expect(unitPriceInclVat(417, VAT_RATES_BPS.IE)).toBe(513);
    expect(unitPriceInclVat(333, VAT_RATES_BPS.IE)).toBe(410);
  });

  it("matches priceOrder for a single unit", () => {
    for (const unitPriceMinor of [333, 417, 999, 18999, 64900]) {
      for (const vatRateBps of [VAT_RATES_BPS.GB, VAT_RATES_BPS.IE]) {
        const order = priceOrder({ vatRateBps, lines: [line({ unitPriceMinor })], coupon: null });
        expect(unitPriceInclVat(unitPriceMinor, vatRateBps)).toBe(order.totals.totalMinor);
      }
    }
  });
});

describe("unitPriceIn", () => {
  const prices = { priceGbpMinor: 23950, priceEurMinor: null };

  it("returns the price in the requested currency, or null when the product is not sold in it", () => {
    expect(unitPriceIn(prices, "GBP")).toBe(23950);
    expect(unitPriceIn(prices, "EUR")).toBeNull();
  });
});
