import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { CUSTOMER_EMAIL_HEADER, type OrderSummary, type QuoteRequest } from "@fena/shared";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { resetDatabase } from "./helpers/database";

const OLIVER = "oliver.bennett@example.com";
const AOIFE = "aoife.murphy@example.com";
const SIOBHAN = "siobhan.walsh@example.com";

const app = createApp();

function listOrders(email: string | null) {
  const req = request(app).get("/api/orders");
  if (email !== null) req.set(CUSTOMER_EMAIL_HEADER, email);
  return req;
}

async function placeOrder(email: string, items: QuoteRequest["items"]) {
  const res = await request(app).post("/api/orders").set(CUSTOMER_EMAIL_HEADER, email).send({ items });
  expect(res.status).toBe(201);
  return res.body as { id: string; number: number };
}

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

describe("GET /api/orders", () => {
  it("lists only the customer's own orders, newest first", async () => {
    const first = await placeOrder(OLIVER, [{ productId: "prd_002", quantity: 1 }]);
    await placeOrder(AOIFE, [{ productId: "prd_003", quantity: 1 }]);
    const third = await placeOrder(OLIVER, [{ productId: "prd_003", quantity: 1 }]);

    const res = await listOrders(OLIVER);

    expect(res.status).toBe(200);
    expect(res.body.orders.map((order: OrderSummary) => order.id)).toEqual([third.id, first.id]);
  });

  it("includes the server time, so the list countdown does not depend on the device clock", async () => {
    await placeOrder(OLIVER, [{ productId: "prd_002", quantity: 1 }]);

    const res = await listOrders(OLIVER);

    expect(res.status).toBe(200);
    expect(Math.abs(new Date(res.body.serverTime).getTime() - Date.now())).toBeLessThan(5_000);
  });

  it("returns a summary of each order", async () => {
    const placed = await placeOrder(OLIVER, [
      { productId: "prd_002", quantity: 2 },
      { productId: "prd_009", quantity: 1 },
    ]);

    const res = await listOrders(OLIVER);

    expect(res.body.orders).toEqual([
      {
        id: placed.id,
        number: placed.number,
        createdAt: expect.any(String),
        paymentStatus: "PENDING",
        orderStatus: "AWAITING_PAYMENT",
        currency: "GBP",
        totalMinor: 46797,
        itemCount: 2,
        expiresAt: expect.any(String),
        actions: ["PAY"],
      },
    ]);
  });

  it("computes the actions of every order", async () => {
    const paid = await placeOrder(OLIVER, [{ productId: "prd_002", quantity: 1 }]);
    const overdue = await placeOrder(OLIVER, [{ productId: "prd_003", quantity: 1 }]);
    await prisma.order.update({ where: { id: paid.id }, data: { paymentStatus: "PAID", orderStatus: "CONFIRMED" } });
    await prisma.order.update({ where: { id: overdue.id }, data: { expiresAt: new Date(Date.now() - 1_000) } });

    const res = await listOrders(OLIVER);

    const actionsById = Object.fromEntries(res.body.orders.map((order: OrderSummary) => [order.id, order.actions]));
    expect(actionsById).toEqual({ [paid.id]: ["REQUEST_REFUND"], [overdue.id]: [] });
  });

  it("returns at most the 50 most recent orders", async () => {
    const createdAt = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000);
    await prisma.order.createMany({
      data: Array.from({ length: 51 }, (_, index) => ({
        customerId: "cus_001",
        currency: "GBP" as const,
        deliveryCountry: "GB" as const,
        vatRateBps: 2000,
        netMinor: 100,
        discountMinor: 0,
        vatMinor: 20,
        totalMinor: 120,
        createdAt: createdAt(51 - index),
        expiresAt: createdAt(41 - index),
      })),
    });

    const res = await listOrders(OLIVER);

    const numbers = res.body.orders.map((order: OrderSummary) => order.number);
    expect(numbers).toHaveLength(50);
    expect(numbers[0]).toBe(51);
    expect(numbers).not.toContain(1);
  });

  it("returns an empty list for a customer without orders", async () => {
    const res = await listOrders(SIOBHAN);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ serverTime: expect.any(String), orders: [] });
  });

  it("rejects a missing header (400) and an unknown email (404)", async () => {
    expect((await listOrders(null)).status).toBe(400);
    expect((await listOrders("nobody@example.com")).body.error.code).toBe("CUSTOMER_NOT_FOUND");
  });
});
