import type { Currency, ProductCategory } from "./index";

export const AVAILABILITIES = ["IN_STOCK", "BACKORDER", "OUT_OF_STOCK", "NOT_AVAILABLE_IN_REGION"] as const;
export type Availability = (typeof AVAILABILITIES)[number];

export interface CatalogProduct {
  id: string;
  name: string;
  shortDescription: string;
  category: ProductCategory | null;
  availability: Availability;
  unitPriceInclVatMinor: number | null;
  stockLeft: number | null;
}

export interface ProductsResponse {
  currency: Currency;
  vatRateBps: number;
  products: CatalogProduct[];
}
