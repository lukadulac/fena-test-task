import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { CUSTOMER_EMAIL_HEADER, type OrderDetails, type QuoteRequest } from "@fena/shared";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { expireOverdueOrders } from "../src/services/expiry.service";
import { resetDatabase } from "./helpers/database";

const OLIVER = "oliver.bennett@example.com";

const app = createApp();

async function placeOrder(body: { items: QuoteRequest["items"]; couponCode?: string }): Promise<OrderDetails> {
  const res = await request(app).post("/api/orders").set(CUSTOMER_EMAIL_HEADER, OLIVER).send(body);
  expect(res.status).toBe(201);
  return res.body;
}

async function makeOverdue(orderId: string) {
  await prisma.order.update({ where: { id: orderId }, data: { expiresAt: new Date(Date.now() - 1_000) } });
}

async function stockOf(productId: string) {
  return (await prisma.product.findUniqueOrThrow({ where: { id: productId } })).inStock;
}

async function abandonedCount() {
  return (await prisma.customer.findUniqueOrThrow({ where: { id: "cus_001" } })).abandonedOrdersCount;
}

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

describe("expireOverdueOrders", () => {
  it("expires an unpaid order after its deadline and releases everything it reserved", async () => {
    const order = await placeOrder({ items: [{ productId: "prd_004", quantity: 1 }, { productId: "prd_008", quantity: 1 }], couponCode: "WELCOME10" });
    await makeOverdue(order.id);

    expect(await expireOverdueOrders()).toBe(1);

    const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(stored).toMatchObject({ paymentStatus: "EXPIRED", orderStatus: "CANCELLED" });
    expect(stored.expiredAt).toBeInstanceOf(Date);
    expect(await stockOf("prd_004")).toBe(1);
    expect(await stockOf("prd_008")).toBe(0);
    expect(await abandonedCount()).toBe(2);

    const me = await request(app).get("/api/me").set(CUSTOMER_EMAIL_HEADER, OLIVER);
    expect(me.body.coupons.map((coupon: { code: string }) => coupon.code)).toEqual(["WELCOME10"]);
  });

  it("leaves orders inside the payment window and paid orders alone", async () => {
    const waiting = await placeOrder({ items: [{ productId: "prd_002", quantity: 1 }] });
    const paid = await placeOrder({ items: [{ productId: "prd_003", quantity: 1 }] });
    await prisma.order.update({
      where: { id: paid.id },
      data: { paymentStatus: "PAID", orderStatus: "CONFIRMED", expiresAt: new Date(Date.now() - 1_000) },
    });

    expect(await expireOverdueOrders()).toBe(0);

    expect((await prisma.order.findUniqueOrThrow({ where: { id: waiting.id } })).paymentStatus).toBe("PENDING");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: paid.id } })).paymentStatus).toBe("PAID");
    expect(await stockOf("prd_002")).toBe(24);
    expect(await stockOf("prd_003")).toBe(39);
    expect(await abandonedCount()).toBe(1);
  });

  it("does nothing the second time", async () => {
    const order = await placeOrder({ items: [{ productId: "prd_004", quantity: 1 }] });
    await makeOverdue(order.id);

    expect(await expireOverdueOrders()).toBe(1);
    expect(await expireOverdueOrders()).toBe(0);

    expect(await stockOf("prd_004")).toBe(1);
    expect(await abandonedCount()).toBe(2);
  });

  it("expires each order exactly once when two workers run at the same time", async () => {
    for (const productId of ["prd_001", "prd_002", "prd_003"]) {
      const order = await placeOrder({ items: [{ productId, quantity: 2 }] });
      await makeOverdue(order.id);
    }

    const [first, second] = await Promise.all([expireOverdueOrders(), expireOverdueOrders()]);

    expect(first + second).toBe(3);
    expect(await stockOf("prd_001")).toBe(12);
    expect(await stockOf("prd_002")).toBe(25);
    expect(await stockOf("prd_003")).toBe(40);
    expect(await abandonedCount()).toBe(4);
  });

  it("processes at most 100 orders per run", async () => {
    const past = new Date(Date.now() - 60_000);
    await prisma.order.createMany({
      data: Array.from({ length: 101 }, () => ({
        customerId: "cus_001",
        currency: "GBP" as const,
        deliveryCountry: "GB" as const,
        vatRateBps: 2000,
        netMinor: 100,
        discountMinor: 0,
        vatMinor: 20,
        totalMinor: 120,
        expiresAt: past,
      })),
    });

    expect(await expireOverdueOrders()).toBe(100);
    expect(await expireOverdueOrders()).toBe(1);
  });
});
