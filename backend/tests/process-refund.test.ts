import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CUSTOMER_EMAIL_HEADER, type OrderDetails } from "@fena/shared";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { FakePaymentProvider, paymentProvider, TemporaryPaymentProviderError } from "../src/providers/payment.provider";
import { NoChargeToRefundError } from "../src/errors/domain-errors";
import { processRefund } from "../src/services/refund.service";
import { resetDatabase, snapshotMutableState } from "./helpers/database";

const OLIVER = "oliver.bennett@example.com";

const app = createApp();

async function paidOrderWithRefundRequested(): Promise<OrderDetails> {
  const placed = await request(app)
    .post("/api/orders")
    .set(CUSTOMER_EMAIL_HEADER, OLIVER)
    .send({ items: [{ productId: "prd_004", quantity: 1 }, { productId: "prd_008", quantity: 1 }], couponCode: "WELCOME10" });
  expect(placed.status).toBe(201);
  const paid = await request(app)
    .post(`/api/orders/${placed.body.id}/payments`)
    .set(CUSTOMER_EMAIL_HEADER, OLIVER)
    .send({ outcome: "SUCCESS" });
  expect(paid.status).toBe(201);
  const refund = await request(app).post(`/api/orders/${placed.body.id}/refund`).set(CUSTOMER_EMAIL_HEADER, OLIVER).send();
  expect(refund.status).toBe(202);
  return refund.body;
}

async function stockOf(productId: string) {
  return (await prisma.product.findUniqueOrThrow({ where: { id: productId } })).inStock;
}

async function completedCount() {
  return (await prisma.customer.findUniqueOrThrow({ where: { id: "cus_001" } })).completedOrdersCount;
}

beforeEach(resetDatabase);
afterEach(() => vi.restoreAllMocks());
afterAll(() => prisma.$disconnect());

describe("processRefund", () => {
  it("refunds the full amount, returns the stock, uncounts the order and records the refund email", async () => {
    const order = await paidOrderWithRefundRequested();
    const completedBefore = await completedCount();

    expect(await processRefund(order.id)).toBe("REFUNDED");

    const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(stored).toMatchObject({
      paymentStatus: "REFUNDED",
      orderStatus: "REFUNDED",
      refundedAt: expect.any(Date),
      refundReference: expect.stringMatching(/^fake_refund_/),
    });
    expect(await stockOf("prd_004")).toBe(1);
    expect(await stockOf("prd_008")).toBe(0);
    expect(await completedCount()).toBe(completedBefore - 1);
    expect(await prisma.outboxEvent.findMany({ where: { type: "ORDER_REFUNDED" } })).toMatchObject([
      { orderId: order.id, publishedAt: null },
    ]);

    const details = await request(app).get(`/api/orders/${order.id}`).set(CUSTOMER_EMAIL_HEADER, OLIVER);
    expect(details.body).toMatchObject({
      paymentStatus: "REFUNDED",
      orderStatus: "REFUNDED",
      refundedAt: expect.any(String),
      refundEmail: { status: "PENDING", sentAt: null },
      actions: [],
    });
  });

  it("keeps the coupon used up and linked to the order", async () => {
    const order = await paidOrderWithRefundRequested();

    await processRefund(order.id);

    expect(
      await prisma.coupon.findUniqueOrThrow({ where: { customerId_code: { customerId: "cus_001", code: "WELCOME10" } } }),
    ).toMatchObject({ expired: true, reservedByOrderId: order.id });
  });

  it("asks the provider for the order total, referencing the successful payment", async () => {
    const order = await paidOrderWithRefundRequested();
    const charge = await prisma.paymentAttempt.findFirstOrThrow({ where: { orderId: order.id, status: "SUCCEEDED" } });
    const refund = vi.spyOn(paymentProvider, "refund");

    await processRefund(order.id);

    expect(refund).toHaveBeenCalledExactlyOnceWith({
      orderId: order.id,
      providerReference: charge.providerReference,
      amountMinor: order.totals.totalMinor,
      currency: "GBP",
    });
  });

  it("does nothing the second time (redelivered job)", async () => {
    const order = await paidOrderWithRefundRequested();
    const refund = vi.spyOn(paymentProvider, "refund");
    await processRefund(order.id);
    const afterFirst = await snapshotMutableState();
    const completedAfterFirst = await completedCount();

    expect(await processRefund(order.id)).toBe("SKIPPED");

    expect(refund).toHaveBeenCalledTimes(1);
    expect(await snapshotMutableState()).toEqual(afterFirst);
    expect(await completedCount()).toBe(completedAfterFirst);
    expect(await prisma.outboxEvent.count({ where: { type: "ORDER_REFUNDED" } })).toBe(1);
  });

  it("refunds once when two workers process the same order at the same time", async () => {
    const order = await paidOrderWithRefundRequested();
    const real = new FakePaymentProvider(0);
    const refund = vi.spyOn(paymentProvider, "refund").mockImplementation(async (req) => {
      await new Promise((resolve) => setTimeout(resolve, 200));
      return real.refund(req);
    });
    const completedBefore = await completedCount();

    const results = await Promise.all([processRefund(order.id), processRefund(order.id)]);

    expect(results.sort()).toEqual(["REFUNDED", "SKIPPED"]);
    expect(refund).toHaveBeenCalledTimes(1);
    expect(await stockOf("prd_004")).toBe(1);
    expect(await completedCount()).toBe(completedBefore - 1);
  });

  it("leaves the order REFUND_PENDING and changes nothing when the provider fails", async () => {
    const order = await paidOrderWithRefundRequested();
    vi.spyOn(paymentProvider, "refund").mockRejectedValue(new TemporaryPaymentProviderError("Provider down"));
    const before = await snapshotMutableState();
    const completedBefore = await completedCount();

    await expect(processRefund(order.id)).rejects.toThrow("Provider down");

    expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({
      paymentStatus: "REFUND_PENDING",
      orderStatus: "CONFIRMED",
      refundedAt: null,
    });
    expect(await snapshotMutableState()).toEqual(before);
    expect(await completedCount()).toBe(completedBefore);
    expect(await prisma.outboxEvent.count({ where: { type: "ORDER_REFUNDED" } })).toBe(0);
    expect(await prisma.notification.count({ where: { type: "REFUND_CONFIRMATION" } })).toBe(0);
  });

  it("skips an order whose refund was never requested without calling the provider", async () => {
    const placed = await request(app)
      .post("/api/orders")
      .set(CUSTOMER_EMAIL_HEADER, OLIVER)
      .send({ items: [{ productId: "prd_002", quantity: 1 }] });
    const refund = vi.spyOn(paymentProvider, "refund");

    expect(await processRefund(placed.body.id)).toBe("SKIPPED");

    expect(refund).not.toHaveBeenCalled();
  });
});

describe("processRefund – data that cannot be refunded", () => {
  it("refuses to refund an order without a successful charge and leaves it REFUND_PENDING", async () => {
    const order = await paidOrderWithRefundRequested();
    await prisma.paymentAttempt.deleteMany({ where: { orderId: order.id } });
    const refund = vi.spyOn(paymentProvider, "refund");

    await expect(processRefund(order.id)).rejects.toBeInstanceOf(NoChargeToRefundError);

    expect(refund).not.toHaveBeenCalled();
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus).toBe("REFUND_PENDING");
  });
});

describe("FakePaymentProvider.refund", () => {
  it("fails temporarily with the configured probability", async () => {
    const request = { orderId: "o", providerReference: "fake_x", amountMinor: 100, currency: "GBP" as const };

    await expect(new FakePaymentProvider(1).refund(request)).rejects.toBeInstanceOf(TemporaryPaymentProviderError);
    await expect(new FakePaymentProvider(0).refund(request)).resolves.toEqual({
      refundReference: expect.stringMatching(/^fake_refund_/),
    });
  });
});
