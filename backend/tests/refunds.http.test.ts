import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { CUSTOMER_EMAIL_HEADER, type OrderDetails } from "@fena/shared";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { resetDatabase, snapshotMutableState } from "./helpers/database";

const OLIVER = "oliver.bennett@example.com";
const AOIFE = "aoife.murphy@example.com";

const app = createApp();

function requestRefund(email: string, orderId: string) {
  return request(app).post(`/api/orders/${orderId}/refund`).set(CUSTOMER_EMAIL_HEADER, email).send();
}

async function placeOlivers(): Promise<OrderDetails> {
  const res = await request(app)
    .post("/api/orders")
    .set(CUSTOMER_EMAIL_HEADER, OLIVER)
    .send({ items: [{ productId: "prd_004", quantity: 1 }], couponCode: "WELCOME10" });
  expect(res.status).toBe(201);
  return res.body;
}

async function placeAndPayOlivers(): Promise<OrderDetails> {
  const order = await placeOlivers();
  const res = await request(app)
    .post(`/api/orders/${order.id}/payments`)
    .set(CUSTOMER_EMAIL_HEADER, OLIVER)
    .send({ outcome: "SUCCESS" });
  expect(res.status).toBe(201);
  return res.body;
}

async function refundEvents() {
  return prisma.outboxEvent.findMany({ where: { type: "REFUND_REQUESTED" } });
}

async function customerCounters() {
  return prisma.customer.findUniqueOrThrow({
    where: { id: "cus_001" },
    select: { completedOrdersCount: true, abandonedOrdersCount: true },
  });
}

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

describe("POST /api/orders/:id/refund – paid order", () => {
  it("accepts the request, marks the refund pending and records a REFUND_REQUESTED event", async () => {
    const order = await placeAndPayOlivers();

    const res = await requestRefund(OLIVER, order.id);

    expect(res.status).toBe(202);
    expect(res.body).toMatchObject({
      id: order.id,
      paymentStatus: "REFUND_PENDING",
      orderStatus: "CONFIRMED",
      refundRequestedAt: expect.any(String),
      refundedAt: null,
      refundEmail: null,
      actions: [],
    });
    expect(await refundEvents()).toMatchObject([{ orderId: order.id, publishedAt: null }]);
  });

  it("does not return stock, touch the coupon or change counters until the refund is processed", async () => {
    const order = await placeAndPayOlivers();
    const before = await snapshotMutableState();
    const countersBefore = await customerCounters();

    await requestRefund(OLIVER, order.id);

    expect(await snapshotMutableState()).toEqual(before);
    expect(await customerCounters()).toEqual(countersBefore);
  });

  it("shows the pending refund in the order details and the list", async () => {
    const order = await placeAndPayOlivers();
    await requestRefund(OLIVER, order.id);

    const details = await request(app).get(`/api/orders/${order.id}`).set(CUSTOMER_EMAIL_HEADER, OLIVER);
    const list = await request(app).get("/api/orders").set(CUSTOMER_EMAIL_HEADER, OLIVER);

    expect(details.body).toMatchObject({ paymentStatus: "REFUND_PENDING", actions: [] });
    expect(list.body.orders[0]).toMatchObject({ paymentStatus: "REFUND_PENDING", actions: [] });
  });
});

describe("POST /api/orders/:id/refund – not refundable", () => {
  it("rejects an order awaiting payment", async () => {
    const order = await placeOlivers();

    const res = await requestRefund(OLIVER, order.id);

    expect(res.status).toBe(422);
    expect(res.body.error).toEqual({
      code: "ORDER_NOT_REFUNDABLE",
      message: `Order #${order.number} cannot be refunded`,
    });
    expect(await refundEvents()).toHaveLength(0);
  });

  it.each(["EXPIRED", "REFUND_PENDING", "REFUNDED"] as const)("rejects an order with payment status %s", async (status) => {
    const order = await placeOlivers();
    await prisma.order.update({ where: { id: order.id }, data: { paymentStatus: status } });

    const res = await requestRefund(OLIVER, order.id);

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("ORDER_NOT_REFUNDABLE");
    expect(await refundEvents()).toHaveLength(0);
  });

  it("accepts only one of two simultaneous requests (double click)", async () => {
    const order = await placeAndPayOlivers();

    const responses = await Promise.all([requestRefund(OLIVER, order.id), requestRefund(OLIVER, order.id)]);

    expect(responses.map((res) => res.status).sort()).toEqual([202, 422]);
    expect(await refundEvents()).toHaveLength(1);
  });
});

describe("POST /api/orders/:id/refund – access", () => {
  it("returns 404 for another customer's order", async () => {
    const order = await placeAndPayOlivers();

    const res = await requestRefund(AOIFE, order.id);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("ORDER_NOT_FOUND");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus).toBe("PAID");
  });

  it("returns 404 for an unknown order", async () => {
    const res = await requestRefund(OLIVER, "01890000-0000-7000-8000-000000000000");

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("ORDER_NOT_FOUND");
  });
});
