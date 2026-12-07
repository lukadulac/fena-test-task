import type { Customer, Product } from "@fena/database";
import type { Availability, CatalogProduct, ProductsResponse } from "@fena/shared";
import { prisma } from "../db";
import { VAT_RATES_BPS } from "../vat-rates";
import { unitPriceIn, unitPriceInclVat } from "./pricing.service";

export const LOW_STOCK_THRESHOLD = 5;

function availabilityOf(product: Product, unitPriceMinor: number | null): Availability {
  if (unitPriceMinor === null) return "NOT_AVAILABLE_IN_REGION";
  if (product.inStock > 0) return "IN_STOCK";
  if (product.allowSellingWhenOutOfStock) return "BACKORDER";
  return "OUT_OF_STOCK";
}

export async function listProducts(customer: Customer): Promise<ProductsResponse> {
  const currency = customer.orderCurrency;
  const vatRateBps = VAT_RATES_BPS[customer.deliveryCountry];
  const products = await prisma.product.findMany({ orderBy: { id: "asc" } });

  return {
    currency,
    vatRateBps,
    products: products.map((product): CatalogProduct => {
      const unitPriceMinor = unitPriceIn(product, currency);
      const availability = availabilityOf(product, unitPriceMinor);
      return {
        id: product.id,
        name: product.name,
        shortDescription: product.shortDescription,
        category: product.category,
        availability,
        unitPriceInclVatMinor: unitPriceMinor === null ? null : unitPriceInclVat(unitPriceMinor, vatRateBps),
        stockLeft:
          availability === "IN_STOCK" && !product.allowSellingWhenOutOfStock && product.inStock <= LOW_STOCK_THRESHOLD
            ? product.inStock
            : null,
      };
    }),
  };
}
