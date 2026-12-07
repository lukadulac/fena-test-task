import type { Currency, Customer, Product } from "@fena/database";
import type { QuoteRequest, QuoteResponse } from "@fena/shared";
import { prisma } from "../db";
import {
  CouponExpiredError,
  CouponInUseError,
  CouponNotFoundError,
  InsufficientStockError,
  ProductNotAvailableInRegionError,
  ProductNotFoundError,
} from "../errors/domain-errors";
import { VAT_RATES_BPS } from "../vat-rates";
import { priceOrder, type PricingCoupon } from "./pricing.service";

function unitPriceIn(product: Product, currency: Currency): number | null {
  return currency === "GBP" ? product.priceGbpMinor : product.priceEurMinor;
}

/**
 * Prices a cart for a customer without writing anything.
 *
 * Checks run in a fixed order and the first failure is returned:
 * product exists → price in the customer's currency → stock → coupon → coupon category.
 * Stock is only checked here; it is reserved later, at order creation.
 */
export async function quoteOrder(customer: Customer, request: QuoteRequest): Promise<QuoteResponse> {
  const currency = customer.orderCurrency;
  const vatRateBps = VAT_RATES_BPS[customer.deliveryCountry];

  const products = await prisma.product.findMany({
    where: { id: { in: request.items.map((item) => item.productId) } },
  });
  const productsById = new Map(products.map((product) => [product.id, product]));

  // Resolve every requested product first, so "not found" wins over other errors.
  const requested = request.items.map((item) => {
    const product = productsById.get(item.productId);
    if (!product) throw new ProductNotFoundError(item.productId);
    return { product, quantity: item.quantity };
  });

  for (const { product } of requested) {
    if (unitPriceIn(product, currency) === null) throw new ProductNotAvailableInRegionError(product.name);
  }

  for (const { product, quantity } of requested) {
    if (!product.allowSellingWhenOutOfStock && product.inStock < quantity) {
      throw new InsufficientStockError(product.name, product.inStock);
    }
  }

  const coupon = request.couponCode ? await findUsableCoupon(customer.id, request.couponCode) : null;

  const priced = priceOrder({
    vatRateBps,
    coupon,
    lines: requested.map(({ product, quantity }) => ({
      productId: product.id,
      name: product.name,
      category: product.category,
      unitPriceMinor: unitPriceIn(product, currency)!, // checked above
      quantity,
    })),
  });

  return {
    currency,
    deliveryCountry: customer.deliveryCountry,
    vatRateBps,
    coupon,
    lines: priced.lines,
    totals: priced.totals,
  };
}

/** Coupons are always looked up within the customer's own coupons. */
async function findUsableCoupon(customerId: string, code: string): Promise<PricingCoupon> {
  const coupon = await prisma.coupon.findUnique({ where: { customerId_code: { customerId, code } } });

  if (!coupon) throw new CouponNotFoundError(code);
  if (coupon.expired) throw new CouponExpiredError(code); // includes coupons already used by a paid order
  if (coupon.reservedByOrderId) throw new CouponInUseError(code); // held by an order awaiting payment

  return { code: coupon.code, percentage: coupon.discountPercentage, category: coupon.category };
}
