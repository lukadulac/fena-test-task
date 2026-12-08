import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CUSTOMER_EMAIL_HEADER, type OrderDetails } from "@fena/shared";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { FakePaymentProvider, paymentProvider } from "../src/providers/payment.provider";
import { expireOverdueOrders } from "../src/services/expiry.service";
import { resetDatabase } from "./helpers/database";

const OLIVER = "oliver.bennett@example.com";
const EMILY = "emily.carter@example.com";

const app = createApp();

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function placeOrder(email: string, productId: string, couponCode?: string): Promise<OrderDetails> {
  const res = await request(app)
    .post("/api/orders")
    .set(CUSTOMER_EMAIL_HEADER, email)
    .send({ items: [{ productId, quantity: 1 }], couponCode });
  expect(res.status).toBe(201);
  return res.body;
}

beforeEach(resetDatabase);
afterEach(() => vi.restoreAllMocks());
afterAll(() => prisma.$disconnect());

describe("payment versus expiry", () => {
  it("a payment that started inside the window wins; the expiry routine skips that order and expires the others", async () => {
    const paying = await placeOrder(OLIVER, "prd_002", "WELCOME10");
    const abandoned = await placeOrder(EMILY, "prd_004");
    const deadline = new Date(Date.now() + 500);
    await prisma.order.update({ where: { id: paying.id }, data: { expiresAt: deadline } });
    await prisma.order.update({ where: { id: abandoned.id }, data: { expiresAt: new Date(Date.now() - 1_000) } });

    let expiredWhilePaying: number | undefined;
    const realProvider = new FakePaymentProvider(0);
    vi.spyOn(paymentProvider, "charge").mockImplementation(async (chargeRequest) => {
      await sleep(deadline.getTime() - Date.now() + 200);
      expiredWhilePaying = await expireOverdueOrders();
      return realProvider.charge(chargeRequest);
    });

    const res = await request(app)
      .post(`/api/orders/${paying.id}/payments`)
      .set(CUSTOMER_EMAIL_HEADER, OLIVER)
      .send({ outcome: "SUCCESS" });

    expect(res.status).toBe(201);
    expect(res.body.paymentStatus).toBe("PAID");
    expect(expiredWhilePaying).toBe(1);
    expect(await expireOverdueOrders()).toBe(0);

    expect(await prisma.order.findUniqueOrThrow({ where: { id: abandoned.id } })).toMatchObject({ paymentStatus: "EXPIRED" });
    expect((await prisma.product.findUniqueOrThrow({ where: { id: "prd_004" } })).inStock).toBe(1);

    const stored = await prisma.order.findUniqueOrThrow({ where: { id: paying.id } });
    expect(stored).toMatchObject({ paymentStatus: "PAID", orderStatus: "CONFIRMED", expiredAt: null });
    expect((await prisma.product.findUniqueOrThrow({ where: { id: "prd_002" } })).inStock).toBe(24);
    expect(await prisma.coupon.findUniqueOrThrow({ where: { customerId_code: { customerId: "cus_001", code: "WELCOME10" } } })).toMatchObject({
      expired: true,
      reservedByOrderId: paying.id,
    });
    expect(await prisma.customer.findUniqueOrThrow({ where: { id: "cus_001" } })).toMatchObject({
      completedOrdersCount: 5,
      abandonedOrdersCount: 1,
    });
  });
});
