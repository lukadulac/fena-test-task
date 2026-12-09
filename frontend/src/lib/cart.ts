import { MAX_QUANTITY_PER_LINE, type QuoteRequestInput } from "@fena/shared";

export interface CartItem {
  productId: string;
  quantity: number;
}

export interface Cart {
  items: CartItem[];
  couponCode: string | null;
}

export const EMPTY_CART: Cart = { items: [], couponCode: null };

export function quantityLimit(stockLeft: number | null): number {
  return stockLeft ?? MAX_QUANTITY_PER_LINE;
}

export function clampQuantity(quantity: number, limit: number): number {
  const max = Math.max(1, Math.min(limit, MAX_QUANTITY_PER_LINE));
  if (!Number.isFinite(quantity)) return 1;
  return Math.min(Math.max(Math.trunc(quantity), 1), max);
}

export function quantityInCart(cart: Cart, productId: string): number {
  return cart.items.find((item) => item.productId === productId)?.quantity ?? 0;
}

export function addItem(cart: Cart, productId: string, quantity: number, limit: number): Cart {
  const current = quantityInCart(cart, productId);
  if (current === 0) {
    return { ...cart, items: [...cart.items, { productId, quantity: clampQuantity(quantity, limit) }] };
  }
  return setQuantity(cart, productId, current + quantity, limit);
}

export function setQuantity(cart: Cart, productId: string, quantity: number, limit: number): Cart {
  return {
    ...cart,
    items: cart.items.map((item) =>
      item.productId === productId ? { ...item, quantity: clampQuantity(quantity, limit) } : item,
    ),
  };
}

export function removeItem(cart: Cart, productId: string): Cart {
  return { ...cart, items: cart.items.filter((item) => item.productId !== productId) };
}

export function normalizeCouponCode(code: string): string {
  return code.trim().toUpperCase();
}

export function applyCoupon(cart: Cart, code: string): Cart {
  const couponCode = normalizeCouponCode(code);
  return { ...cart, couponCode: couponCode === "" ? null : couponCode };
}

export function removeCoupon(cart: Cart): Cart {
  return { ...cart, couponCode: null };
}

export function emptyCart(): Cart {
  return EMPTY_CART;
}

export function lineCount(cart: Cart): number {
  return cart.items.length;
}

export function toQuoteRequest(cart: Cart): QuoteRequestInput | null {
  if (cart.items.length === 0) return null;
  return {
    items: cart.items.map(({ productId, quantity }) => ({ productId, quantity })),
    ...(cart.couponCode ? { couponCode: cart.couponCode } : {}),
  };
}

export function unknownProductIds(cart: Cart, knownProductIds: ReadonlySet<string>): string[] {
  return cart.items.filter((item) => !knownProductIds.has(item.productId)).map((item) => item.productId);
}

export function replaceWithOrder(lines: readonly { productId: string; quantity: number }[]): Cart {
  return {
    items: lines.map(({ productId, quantity }) => ({ productId, quantity: clampQuantity(quantity, MAX_QUANTITY_PER_LINE) })),
    couponCode: null,
  };
}
