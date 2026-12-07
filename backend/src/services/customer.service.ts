import type { Customer } from "@fena/database";
import type { MeResponse } from "@fena/shared";
import { prisma } from "../db";
import { VAT_RATES_BPS } from "../vat-rates";

export async function getProfile(customer: Customer): Promise<MeResponse> {
  const coupons = await prisma.coupon.findMany({
    where: { customerId: customer.id, expired: false, reservedByOrderId: null },
    orderBy: { code: "asc" },
  });

  return {
    name: customer.name,
    email: customer.email,
    deliveryCountry: customer.deliveryCountry,
    orderCurrency: customer.orderCurrency,
    vatRateBps: VAT_RATES_BPS[customer.deliveryCountry],
    coupons: coupons.map((coupon) => ({
      code: coupon.code,
      percentage: coupon.discountPercentage,
      category: coupon.category,
    })),
  };
}
