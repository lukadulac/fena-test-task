import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CUSTOMER_EMAIL_HEADER, type OrderDetails } from "@fena/shared";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { FakePaymentProvider, paymentProvider } from "../src/providers/payment.provider";
import { expireOverdueOrders } from "../src/services/expiry.service";
import { resetDatabase, waitUntilARequestWaitsForALock } from "./helpers/database";

const OLIVER = "oliver.bennett@example.com";

const app = createApp();

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(resetDatabase);
afterEach(() => vi.restoreAllMocks());
afterAll(() => prisma.$disconnect());

describe("payment versus expiry", () => {
  it("a payment that started inside the window wins; the expiry routine skips the order", async () => {
    const placed = await request(app)
      .post("/api/orders")
      .set(CUSTOMER_EMAIL_HEADER, OLIVER)
      .send({ items: [{ productId: "prd_002", quantity: 1 }], couponCode: "WELCOME10" });
    const order: OrderDetails = placed.body;
    const deadline = new Date(Date.now() + 500);
    await prisma.order.update({ where: { id: order.id }, data: { expiresAt: deadline } });

    let expiryRun: Promise<number> | undefined;
    const realProvider = new FakePaymentProvider();
    vi.spyOn(paymentProvider, "charge").mockImplementation(async (chargeRequest) => {
      await sleep(deadline.getTime() - Date.now() + 200);
      expiryRun = expireOverdueOrders();
      await waitUntilARequestWaitsForALock();
      return realProvider.charge(chargeRequest);
    });

    const res = await request(app)
      .post(`/api/orders/${order.id}/payments`)
      .set(CUSTOMER_EMAIL_HEADER, OLIVER)
      .send({ outcome: "SUCCESS" });

    expect(res.status).toBe(201);
    expect(res.body.paymentStatus).toBe("PAID");
    expect(await expiryRun).toBe(0);

    const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(stored).toMatchObject({ paymentStatus: "PAID", orderStatus: "CONFIRMED", expiredAt: null });
    expect((await prisma.product.findUniqueOrThrow({ where: { id: "prd_002" } })).inStock).toBe(24);
    expect(await prisma.coupon.findUniqueOrThrow({ where: { customerId_code: { customerId: "cus_001", code: "WELCOME10" } } })).toMatchObject({
      expired: true,
      reservedByOrderId: order.id,
    });
    expect(await prisma.customer.findUniqueOrThrow({ where: { id: "cus_001" } })).toMatchObject({
      completedOrdersCount: 5,
      abandonedOrdersCount: 1,
    });
  });
});
