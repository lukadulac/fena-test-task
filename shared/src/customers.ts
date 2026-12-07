import type { Country, Currency } from "./index";
import type { CouponInfo } from "./orders";

export interface MeResponse {
  name: string;
  email: string;
  deliveryCountry: Country;
  orderCurrency: Currency;
  vatRateBps: number;
  coupons: CouponInfo[];
}
