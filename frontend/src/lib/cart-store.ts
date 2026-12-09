import { useCallback, useSyncExternalStore } from "react";
import { EMPTY_CART, type Cart } from "./cart";
import { useCustomerEmail } from "./session";

type CartStorage = Pick<Storage, "getItem" | "setItem">;

const KEY_PREFIX = "fena.cart.";

export function cartStorageKey(email: string): string {
  return `${KEY_PREFIX}${email.toLowerCase()}`;
}

export function parseCart(raw: string | null): Cart {
  if (!raw) return EMPTY_CART;
  try {
    const value = JSON.parse(raw) as Partial<Cart>;
    const items = Array.isArray(value.items)
      ? value.items.filter(
          (item) =>
            typeof item?.productId === "string" && Number.isInteger(item.quantity) && item.quantity > 0,
        )
      : [];
    const couponCode = typeof value.couponCode === "string" && value.couponCode !== "" ? value.couponCode : null;
    return { items, couponCode };
  } catch {
    return EMPTY_CART;
  }
}

export function loadCart(storage: CartStorage, email: string): Cart {
  return parseCart(storage.getItem(cartStorageKey(email)));
}

export function saveCart(storage: CartStorage, email: string, cart: Cart): void {
  storage.setItem(cartStorageKey(email), JSON.stringify(cart));
}

const listeners = new Set<() => void>();
const snapshots = new Map<string, { raw: string | null; cart: Cart }>();

function snapshot(email: string): Cart {
  const raw = localStorage.getItem(cartStorageKey(email));
  const cached = snapshots.get(email);
  if (cached && cached.raw === raw) return cached.cart;
  const cart = parseCart(raw);
  snapshots.set(email, { raw, cart });
  return cart;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith(KEY_PREFIX)) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useCart(): [Cart, (change: (cart: Cart) => Cart) => void] {
  const email = useCustomerEmail();
  const cart = useSyncExternalStore(subscribe, () => (email ? snapshot(email) : EMPTY_CART));

  const update = useCallback(
    (change: (cart: Cart) => Cart) => {
      if (!email) return;
      saveCart(localStorage, email, change(snapshot(email)));
      for (const listener of listeners) listener();
    },
    [email],
  );

  return [cart, update];
}
