import type { Country } from "@fena/shared";

/**
 * Standard VAT rate per delivery country, in basis points (2000 = 20.00%).
 * The only place VAT rates are defined. Verified December 2026.
 */
export const VAT_RATES_BPS: Record<Country, number> = {
  GB: 2000,
  IE: 2300,
};
