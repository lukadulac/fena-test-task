import { MAX_QUANTITY_PER_LINE } from "@fena/shared";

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

export function emptyCart(): Cart {
  return EMPTY_CART;
}

export function lineCount(cart: Cart): number {
  return cart.items.length;
}
