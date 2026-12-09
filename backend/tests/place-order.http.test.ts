import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { CUSTOMER_EMAIL_HEADER, type QuoteRequest } from "@fena/shared";
import { createApp } from "../src/app";
import { config } from "../src/config";
import { prisma } from "../src/db";
import { reserveCouponWithPendingOrder, resetDatabase, snapshotMutableState } from "./helpers/database";

const OLIVER = "oliver.bennett@example.com";
const AOIFE = "aoife.murphy@example.com";

const app = createApp();

function placeOrder(email: string | null, body: unknown) {
  const req = request(app).post("/api/orders");
  if (email !== null) req.set(CUSTOMER_EMAIL_HEADER, email);
  return req.send(body as object);
}

function quote(email: string, body: unknown) {
  return request(app).post("/api/orders/quote").set(CUSTOMER_EMAIL_HEADER, email).send(body as object);
}

const items = (...lines: [string, number][]): QuoteRequest["items"] =>
  lines.map(([productId, quantity]) => ({ productId, quantity }));

async function stockOf(productId: string) {
  return (await prisma.product.findUniqueOrThrow({ where: { id: productId } })).inStock;
}

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

describe("POST /api/orders – placing an order", () => {
  it("creates the worked example for Aoife and returns the order details", async () => {
    const before = Date.now();

    const res = await placeOrder(AOIFE, { items: items(["prd_001", 1], ["prd_003", 1]), couponCode: "HOME15" });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      number: 1,
      paymentStatus: "PENDING",
      orderStatus: "AWAITING_PAYMENT",
      currency: "EUR",
      deliveryCountry: "IE",
      vatRateBps: 2300,
      coupon: { code: "HOME15", percentage: 15, category: "furniture" },
      lines: [
        { productId: "prd_001", name: "Oak Dining Table", category: "furniture", quantity: 1, unitPriceMinor: 64900, netMinor: 64900, discountMinor: 9735, vatMinor: 12688, totalMinor: 67853 },
        { productId: "prd_003", name: "Noise-Cancelling Headphones", category: "electronics", quantity: 1, unitPriceMinor: 28999, netMinor: 28999, discountMinor: 0, vatMinor: 6670, totalMinor: 35669 },
      ],
      totals: { netMinor: 93899, discountMinor: 9735, vatMinor: 19358, totalMinor: 103522 },
      paymentAttempts: [],
      actions: ["PAY"],
    });
    expect(res.body.id).toEqual(expect.any(String));

    const expiresAt = new Date(res.body.expiresAt).getTime();
    expect(expiresAt).toBeGreaterThanOrEqual(before + 10 * 60_000);
    expect(expiresAt).toBeLessThanOrEqual(Date.now() + 10 * 60_000);
    expect(Math.abs(new Date(res.body.serverTime).getTime() - Date.now())).toBeLessThan(5_000);
  });

  it("uses the configured payment window", async () => {
    const defaultWindow = config.PAYMENT_WINDOW_MINUTES;
    config.PAYMENT_WINDOW_MINUTES = 1;
    try {
      const before = Date.now();

      const res = await placeOrder(OLIVER, { items: items(["prd_002", 1]) });

      const expiresAt = new Date(res.body.expiresAt).getTime();
      expect(expiresAt).toBeGreaterThanOrEqual(before + 60_000);
      expect(expiresAt).toBeLessThanOrEqual(Date.now() + 60_000);
    } finally {
      config.PAYMENT_WINDOW_MINUTES = defaultWindow;
    }
  });

  it("charges exactly what the quote showed for the same cart", async () => {
    const body = { items: items(["prd_010", 3], ["prd_002", 2], ["prd_009", 1]), couponCode: "WELCOME10" };

    const reviewed = await quote(OLIVER, body);
    const placed = await placeOrder(OLIVER, body);

    expect(placed.status).toBe(201);
    expect(placed.body.totals).toEqual(reviewed.body.totals);
    expect(placed.body.coupon).toEqual(reviewed.body.coupon);
  });

  it("reserves stock and the coupon, and leaves the customer's counters alone", async () => {
    const res = await placeOrder(AOIFE, { items: items(["prd_001", 2], ["prd_003", 1]), couponCode: "HOME15" });

    expect(await stockOf("prd_001")).toBe(10);
    expect(await stockOf("prd_003")).toBe(39);

    const coupon = await prisma.coupon.findUniqueOrThrow({ where: { customerId_code: { customerId: "cus_002", code: "HOME15" } } });
    expect(coupon).toMatchObject({ reservedByOrderId: res.body.id, expired: false });

    const order = await prisma.order.findUniqueOrThrow({ where: { id: res.body.id }, include: { items: true } });
    expect(order).toMatchObject({ customerId: "cus_002", paymentStatus: "PENDING", orderStatus: "AWAITING_PAYMENT", couponCode: "HOME15", couponPercentage: 15 });
    expect(order.items).toHaveLength(2);

    const customer = await prisma.customer.findUniqueOrThrow({ where: { id: "cus_002" } });
    expect(customer).toMatchObject({ completedOrdersCount: 2, abandonedOrdersCount: 0 });
  });

  it("lets a backorder product go below zero stock (Modular Sofa)", async () => {
    const res = await placeOrder(OLIVER, { items: items(["prd_008", 1]) });

    expect(res.status).toBe(201);
    expect(await stockOf("prd_008")).toBe(-1);
  });

  it("allows a second order while the first one is still awaiting payment", async () => {
    const first = await placeOrder(OLIVER, { items: items(["prd_002", 1]), couponCode: "WELCOME10" });
    const second = await placeOrder(OLIVER, { items: items(["prd_003", 1]) });

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body.number).toBe(first.body.number + 1);
    expect(await stockOf("prd_002")).toBe(24);
    expect(await stockOf("prd_003")).toBe(39);
  });
});

describe("POST /api/orders – rejected orders reserve nothing", () => {
  it.each([
    ["out of stock (Mechanical Keyboard)", OLIVER, { items: items(["prd_007", 1]) }, 422, "INSUFFICIENT_STOCK"],
    ["more than in stock (Monitor × 2)", OLIVER, { items: items(["prd_002", 1], ["prd_004", 2]) }, 422, "INSUFFICIENT_STOCK"],
    ["unknown product", OLIVER, { items: items(["prd_999", 1]) }, 404, "PRODUCT_NOT_FOUND"],
    ["not sold in the customer's currency", AOIFE, { items: items(["prd_005", 1]) }, 422, "PRODUCT_NOT_AVAILABLE_IN_REGION"],
    ["expired coupon", OLIVER, { items: items(["prd_002", 1]), couponCode: "SUMMER25" }, 422, "COUPON_EXPIRED"],
    ["category coupon with no matching line", AOIFE, { items: items(["prd_003", 1]), couponCode: "HOME15" }, 422, "COUPON_NOT_APPLICABLE"],
    ["empty cart", OLIVER, { items: [] }, 400, "VALIDATION_ERROR"],
    ["unknown email", "nobody@example.com", { items: items(["prd_002", 1]) }, 404, "CUSTOMER_NOT_FOUND"],
  ])("%s → %i %s", async (_case, email, body, status, code) => {
    const before = await snapshotMutableState();

    const res = await placeOrder(email, body);

    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
    expect(await snapshotMutableState()).toEqual(before);
  });

  it.each([
    ["out of stock (Mechanical Keyboard)", OLIVER, "prd_007", "INSUFFICIENT_STOCK"],
    ["not sold in the customer's currency (Walnut Bookshelf for EUR)", AOIFE, "prd_005", "PRODUCT_NOT_AVAILABLE_IN_REGION"],
  ])("names the product of a line problem so the cart can show it under that line: %s", async (_case, email, productId, code) => {
    const res = await placeOrder(email, { items: items(["prd_002", 1], [productId, 1]) });

    expect(res.status).toBe(422);
    expect(res.body.error).toMatchObject({ code, details: { productId } });
  });

  it("rejects a coupon already held by another order awaiting payment", async () => {
    await reserveCouponWithPendingOrder("cus_001", "WELCOME10");
    const before = await snapshotMutableState();

    const res = await placeOrder(OLIVER, { items: items(["prd_002", 1]), couponCode: "WELCOME10" });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("COUPON_IN_USE");
    expect(await snapshotMutableState()).toEqual(before);
  });

  it("rejects a missing customer header", async () => {
    const res = await placeOrder(null, { items: items(["prd_002", 1]) });

    expect(res.status).toBe(400);
  });
});
