import type { Country, CouponInfo, Currency, ProductCategory } from "@fena/shared";

const LOCALE = "en-GB";

const moneyFormatters = new Map<Currency, Intl.NumberFormat>();

function moneyFormatter(currency: Currency): Intl.NumberFormat {
  let formatter = moneyFormatters.get(currency);
  if (!formatter) {
    formatter = new Intl.NumberFormat(LOCALE, { style: "currency", currency });
    moneyFormatters.set(currency, formatter);
  }
  return formatter;
}

export function formatMoney(minor: number, currency: Currency): string {
  return moneyFormatter(currency).format(minor / 100);
}

export function formatVatRate(bps: number): string {
  return `${bps / 100}%`;
}

export function formatDateTime(iso: string, timeZone?: string): string {
  return `${formatDate(iso, timeZone)}, ${formatTime(iso, timeZone)}`;
}

export function formatDate(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short", year: "numeric", timeZone }).format(
    new Date(iso),
  );
}

export function formatTime(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(LOCALE, { hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).format(
    new Date(iso),
  );
}

export function formatCategory(category: ProductCategory | null): string {
  if (category === "furniture") return "Furniture";
  if (category === "electronics") return "Electronics";
  return "General";
}

export function formatCouponScope(coupon: CouponInfo): string {
  return `${coupon.percentage}% off ${coupon.category ?? "everything"}`;
}

export function formatCountry(country: Country): string {
  return country === "GB" ? "United Kingdom (GB)" : "Ireland (IE)";
}
