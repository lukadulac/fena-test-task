import { describe, expect, it } from "vitest";
import {
  addItem,
  applyCoupon,
  EMPTY_CART,
  emptyCart,
  lineCount,
  quantityLimit,
  removeCoupon,
  removeItem,
  replaceWithOrder,
  setQuantity,
  toQuoteRequest,
  unknownProductIds,
  type Cart,
} from "./cart";
import { cartStorageKey, loadCart, parseCart, saveCart } from "./cart-store";

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("cart", () => {
  it("adds a new product as a line", () => {
    const cart = addItem(EMPTY_CART, "prd_001", 2, 100);
    expect(cart.items).toEqual([{ productId: "prd_001", quantity: 2 }]);
  });

  it("adding the same product again adds to its quantity instead of a second line", () => {
    const cart = addItem(addItem(EMPTY_CART, "prd_001", 2, 100), "prd_001", 3, 100);
    expect(cart.items).toEqual([{ productId: "prd_001", quantity: 5 }]);
  });

  it("adding past the stock left stops at the limit", () => {
    const cart = addItem(addItem(EMPTY_CART, "prd_004", 1, 1), "prd_004", 1, 1);
    expect(cart.items).toEqual([{ productId: "prd_004", quantity: 1 }]);
  });

  it("set quantity is clamped to 1…limit", () => {
    const cart = addItem(EMPTY_CART, "prd_010", 1, 3);
    expect(setQuantity(cart, "prd_010", 0, 3).items[0]?.quantity).toBe(1);
    expect(setQuantity(cart, "prd_010", 9, 3).items[0]?.quantity).toBe(3);
    expect(setQuantity(cart, "prd_010", 2, 3).items[0]?.quantity).toBe(2);
  });

  it("the limit is the stock left when the catalog gives it, otherwise 100", () => {
    expect(quantityLimit(1)).toBe(1);
    expect(quantityLimit(null)).toBe(100);
    expect(setQuantity(addItem(EMPTY_CART, "prd_001", 1, 100), "prd_001", 500, 100).items[0]?.quantity).toBe(100);
  });

  it("removes a line and keeps the others", () => {
    const cart = addItem(addItem(EMPTY_CART, "prd_001", 1, 100), "prd_003", 1, 100);
    expect(removeItem(cart, "prd_001").items).toEqual([{ productId: "prd_003", quantity: 1 }]);
    expect(lineCount(cart)).toBe(2);
  });

  it("clear empties items and coupon", () => {
    expect(emptyCart()).toEqual({ items: [], couponCode: null });
  });
});

describe("cart coupon", () => {
  it("applying a coupon stores the normalised code", () => {
    expect(applyCoupon(EMPTY_CART, "  home15 ").couponCode).toBe("HOME15");
  });

  it("applying a second coupon replaces the first – one coupon per order", () => {
    expect(applyCoupon(applyCoupon(EMPTY_CART, "HOME15"), "WELCOME10").couponCode).toBe("WELCOME10");
  });

  it("removing the coupon keeps the items", () => {
    const cart = applyCoupon(addItem(EMPTY_CART, "prd_001", 1, 100), "HOME15");
    expect(removeCoupon(cart)).toEqual({ items: [{ productId: "prd_001", quantity: 1 }], couponCode: null });
  });

  it("a blank code applies nothing", () => {
    expect(applyCoupon(EMPTY_CART, "   ").couponCode).toBeNull();
  });
});

describe("order again", () => {
  it("replaces the current cart with the order's lines and drops the coupon", () => {
    const order = [
      { productId: "prd_001", quantity: 1 },
      { productId: "prd_003", quantity: 2 },
    ];
    expect(replaceWithOrder(order)).toEqual({ items: order, couponCode: null });
  });
});

describe("cart → quote request", () => {
  it("an empty cart is not sent for a quote", () => {
    expect(toQuoteRequest(EMPTY_CART)).toBeNull();
  });

  it("sends items in cart order and the coupon only when one is applied", () => {
    const cart = addItem(addItem(EMPTY_CART, "prd_001", 1, 100), "prd_003", 2, 100);
    expect(toQuoteRequest(cart)).toEqual({
      items: [
        { productId: "prd_001", quantity: 1 },
        { productId: "prd_003", quantity: 2 },
      ],
    });
    expect(toQuoteRequest({ ...cart, couponCode: "HOME15" })?.couponCode).toBe("HOME15");
  });

  it("finds cart lines whose product is no longer in the catalog", () => {
    const cart = addItem(addItem(EMPTY_CART, "prd_001", 1, 100), "prd_gone", 1, 100);
    expect(unknownProductIds(cart, new Set(["prd_001", "prd_003"]))).toEqual(["prd_gone"]);
  });
});

describe("cart storage", () => {
  it("keeps one cart per customer email", () => {
    const storage = memoryStorage();
    const oliversCart: Cart = { items: [{ productId: "prd_005", quantity: 1 }], couponCode: null };
    saveCart(storage, "oliver.bennett@example.com", oliversCart);

    expect(loadCart(storage, "aoife.murphy@example.com")).toEqual(EMPTY_CART);
    expect(loadCart(storage, "oliver.bennett@example.com")).toEqual(oliversCart);
    expect(cartStorageKey("Oliver.Bennett@example.com")).toBe(cartStorageKey("oliver.bennett@example.com"));
  });

  it("a damaged stored value becomes an empty cart and invalid lines are dropped", () => {
    expect(parseCart("{not json")).toEqual(EMPTY_CART);
    expect(
      parseCart(JSON.stringify({ items: [{ productId: "prd_001", quantity: 2 }, { productId: 5 }, { productId: "x", quantity: 0 }] })),
    ).toEqual({ items: [{ productId: "prd_001", quantity: 2 }], couponCode: null });
  });
});
