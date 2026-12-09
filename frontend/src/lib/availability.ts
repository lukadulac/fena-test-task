import type { Availability, CatalogProduct } from "@fena/shared";

export type BadgeTone = "success" | "warning" | "info" | "neutral" | "purple";

export function isOrderable(availability: Availability): boolean {
  return availability === "IN_STOCK" || availability === "BACKORDER";
}

export function availabilityBadge(product: Pick<CatalogProduct, "availability" | "stockLeft">): {
  label: string;
  tone: BadgeTone;
} {
  switch (product.availability) {
    case "IN_STOCK":
      return product.stockLeft === null
        ? { label: "In stock", tone: "success" }
        : { label: `Only ${product.stockLeft} left`, tone: "warning" };
    case "BACKORDER":
      return { label: "Made to order – ships when back in stock", tone: "info" };
    case "OUT_OF_STOCK":
      return { label: "Out of stock", tone: "neutral" };
    case "NOT_AVAILABLE_IN_REGION":
      return { label: "Not available in your region", tone: "neutral" };
  }
}
