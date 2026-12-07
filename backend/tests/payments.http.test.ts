import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CUSTOMER_EMAIL_HEADER, type OrderDetails } from "@fena/shared";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { paymentProvider } from "../src/providers/payment.provider";
import { resetDatabase } from "./helpers/database";

const OLIVER = "oliver.bennett@example.com";
const AOIFE = "aoife.murphy@example.com";

const app = createApp();

function pay(email: string | null, orderId: string, body: unknown) {
  const req = request(app).post(`/api/orders/${orderId}/payments`);
  if (email !== null) req.set(CUSTOMER_EMAIL_HEADER, email);
  return req.send(body as object);
}

async function placeOlivers(): Promise<OrderDetails> {
  const res = await request(app)
    .post("/api/orders")
    .set(CUSTOMER_EMAIL_HEADER, OLIVER)
    .send({ items: [{ productId: "prd_002", quantity: 1 }], couponCode: "WELCOME10" });
  expect(res.status).toBe(201);
  return res.body;
}

beforeEach(resetDatabase);
afterEach(() => vi.restoreAllMocks());
afterAll(() => prisma.$disconnect());

describe("POST /api/orders/:id/payments – failed payment", () => {
  it("records the declined attempt and keeps the order open", async () => {
    const order = await placeOlivers();

    const res = await pay(OLIVER, order.id, { outcome: "FAILURE" });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: order.id,
      paymentStatus: "PENDING",
      orderStatus: "AWAITING_PAYMENT",
      actions: ["PAY"],
      paymentAttempts: [
        { status: "FAILED", amountMinor: order.totals.totalMinor, failureReason: "Card declined (simulated)" },
      ],
    });
  });

  it("charges the order total from the server, in the order currency", async () => {
    const order = await placeOlivers();
    const charge = vi.spyOn(paymentProvider, "charge");

    await pay(OLIVER, order.id, { outcome: "FAILURE" });

    expect(charge).toHaveBeenCalledWith({
      orderId: order.id,
      amountMinor: order.totals.totalMinor,
      currency: "GBP",
      outcome: "FAILURE",
    });
  });

  it("allows another attempt after a failure", async () => {
    const order = await placeOlivers();

    await pay(OLIVER, order.id, { outcome: "FAILURE" });
    const second = await pay(OLIVER, order.id, { outcome: "FAILURE" });

    expect(second.status).toBe(201);
    expect(second.body.paymentAttempts).toHaveLength(2);
  });
});

describe("POST /api/orders/:id/payments – orders that cannot be paid", () => {
  it("rejects a payment after the deadline, even before the expiry routine ran", async () => {
    const order = await placeOlivers();
    await prisma.order.update({ where: { id: order.id }, data: { expiresAt: new Date(Date.now() - 1_000) } });
    const charge = vi.spyOn(paymentProvider, "charge");

    const res = await pay(OLIVER, order.id, { outcome: "SUCCESS" });

    expect(res.status).toBe(422);
    expect(res.body.error).toEqual({
      code: "ORDER_EXPIRED",
      message: "The payment window for order #1 has closed. Your items were released – please place a new order.",
    });
    expect(charge).not.toHaveBeenCalled();
    expect(await prisma.paymentAttempt.count()).toBe(0);
  });

  it("rejects a payment for an expired order", async () => {
    const order = await placeOlivers();
    await prisma.order.update({ where: { id: order.id }, data: { paymentStatus: "EXPIRED", orderStatus: "CANCELLED" } });

    const res = await pay(OLIVER, order.id, { outcome: "SUCCESS" });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("ORDER_EXPIRED");
  });

  it.each([
    ["PAID", "CONFIRMED"],
    ["REFUND_PENDING", "CONFIRMED"],
    ["REFUNDED", "REFUNDED"],
  ] as const)("rejects a payment for an order that is %s", async (paymentStatus, orderStatus) => {
    const order = await placeOlivers();
    await prisma.order.update({ where: { id: order.id }, data: { paymentStatus, orderStatus } });
    const charge = vi.spyOn(paymentProvider, "charge");

    const res = await pay(OLIVER, order.id, { outcome: "SUCCESS" });

    expect(res.status).toBe(422);
    expect(res.body.error).toEqual({ code: "ORDER_NOT_PAYABLE", message: "Order #1 has already been paid" });
    expect(charge).not.toHaveBeenCalled();
    expect(await prisma.paymentAttempt.count()).toBe(0);
  });

  it("hides another customer's order and unknown orders behind 404", async () => {
    const order = await placeOlivers();

    expect((await pay(AOIFE, order.id, { outcome: "SUCCESS" })).body.error.code).toBe("ORDER_NOT_FOUND");
    expect((await pay(OLIVER, "019b0000-0000-7000-8000-000000000000", { outcome: "SUCCESS" })).status).toBe(404);
    expect(await prisma.paymentAttempt.count()).toBe(0);
  });

  it.each([[{}], [{ outcome: "MAYBE" }], [{ outcome: "SUCCESS", amountMinor: 1 }]])(
    "rejects an invalid body %j",
    async (body) => {
      const order = await placeOlivers();

      const res = await pay(OLIVER, order.id, body);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    },
  );

  it("rejects a missing header (400) and an unknown email (404)", async () => {
    const order = await placeOlivers();

    expect((await pay(null, order.id, { outcome: "SUCCESS" })).status).toBe(400);
    expect((await pay("nobody@example.com", order.id, { outcome: "SUCCESS" })).body.error.code).toBe("CUSTOMER_NOT_FOUND");
  });
});
