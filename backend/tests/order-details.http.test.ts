import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { CUSTOMER_EMAIL_HEADER, type OrderDetails } from "@fena/shared";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { resetDatabase } from "./helpers/database";

const OLIVER = "oliver.bennett@example.com";
const AOIFE = "aoife.murphy@example.com";

const app = createApp();

function getOrder(email: string | null, id: string) {
  const req = request(app).get(`/api/orders/${id}`);
  if (email !== null) req.set(CUSTOMER_EMAIL_HEADER, email);
  return req;
}

async function placeAoifesOrder(): Promise<OrderDetails> {
  const res = await request(app)
    .post("/api/orders")
    .set(CUSTOMER_EMAIL_HEADER, AOIFE)
    .send({ items: [{ productId: "prd_001", quantity: 1 }, { productId: "prd_003", quantity: 1 }], couponCode: "HOME15" });
  expect(res.status).toBe(201);
  return res.body;
}

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

describe("GET /api/orders/:id", () => {
  it("returns the same details as placing the order did", async () => {
    const placed = await placeAoifesOrder();

    const res = await getOrder(AOIFE, placed.id);

    expect(res.status).toBe(200);
    const { serverTime, ...details } = res.body;
    const { serverTime: _placedServerTime, ...placedDetails } = placed;
    expect(details).toEqual(placedDetails);
    expect(new Date(serverTime).getTime()).toBeGreaterThanOrEqual(new Date(placed.serverTime).getTime());
  });

  it("keeps the snapshot when catalog prices change later", async () => {
    const placed = await placeAoifesOrder();
    await prisma.product.update({ where: { id: "prd_001" }, data: { priceEurMinor: 99900, name: "Renamed Table" } });

    const res = await getOrder(AOIFE, placed.id);

    expect(res.body.lines[0]).toMatchObject({ name: "Oak Dining Table", unitPriceMinor: 64900, totalMinor: 67853 });
    expect(res.body.totals.totalMinor).toBe(103522);
  });

  it("lists payment attempts oldest first", async () => {
    const placed = await placeAoifesOrder();
    await prisma.paymentAttempt.create({
      data: { orderId: placed.id, status: "FAILED", amountMinor: 103522, failureReason: "Card declined", createdAt: new Date(Date.now() - 1_000) },
    });
    await prisma.paymentAttempt.create({
      data: { orderId: placed.id, status: "SUCCEEDED", amountMinor: 103522, providerReference: "fake_123" },
    });

    const res = await getOrder(AOIFE, placed.id);

    expect(res.body.paymentAttempts).toEqual([
      { id: expect.any(String), status: "FAILED", amountMinor: 103522, failureReason: "Card declined", createdAt: expect.any(String) },
      { id: expect.any(String), status: "SUCCEEDED", amountMinor: 103522, failureReason: null, createdAt: expect.any(String) },
    ]);
  });
});

describe("GET /api/orders/:id – actions", () => {
  it("offers PAY while the order is pending and inside the payment window", async () => {
    const placed = await placeAoifesOrder();

    expect((await getOrder(AOIFE, placed.id)).body.actions).toEqual(["PAY"]);
  });

  it("stops offering PAY once the deadline has passed, even before the expiry sweep runs", async () => {
    const placed = await placeAoifesOrder();
    await prisma.order.update({ where: { id: placed.id }, data: { expiresAt: new Date(Date.now() - 1_000) } });

    const res = await getOrder(AOIFE, placed.id);

    expect(res.body.paymentStatus).toBe("PENDING");
    expect(res.body.actions).toEqual([]);
  });

  it.each([
    ["PAID", "CONFIRMED", ["REQUEST_REFUND"]],
    ["REFUND_PENDING", "CONFIRMED", []],
    ["REFUNDED", "REFUNDED", []],
    ["EXPIRED", "CANCELLED", []],
  ] as const)("%s → %j", async (paymentStatus, orderStatus, actions) => {
    const placed = await placeAoifesOrder();
    await prisma.order.update({ where: { id: placed.id }, data: { paymentStatus, orderStatus } });

    const res = await getOrder(AOIFE, placed.id);

    expect(res.body).toMatchObject({ paymentStatus, orderStatus, actions });
  });
});

describe("GET /api/orders/:id – not found", () => {
  it("hides another customer's order behind 404", async () => {
    const placed = await placeAoifesOrder();

    const res = await getOrder(OLIVER, placed.id);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("ORDER_NOT_FOUND");
  });

  it.each(["019b0000-0000-7000-8000-000000000000", "not-an-id"])("returns 404 for unknown id %s", async (id) => {
    const res = await getOrder(OLIVER, id);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("ORDER_NOT_FOUND");
  });

  it("rejects a missing header (400) and an unknown email (404)", async () => {
    const placed = await placeAoifesOrder();

    expect((await getOrder(null, placed.id)).status).toBe(400);
    expect((await getOrder("nobody@example.com", placed.id)).body.error.code).toBe("CUSTOMER_NOT_FOUND");
  });
});
