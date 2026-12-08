import { randomUUID } from "node:crypto";
import request from "supertest";
import type { Worker } from "bullmq";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CUSTOMER_EMAIL_HEADER } from "@fena/shared";
import { createApp } from "../src/app";
import { config } from "../src/config";
import { prisma } from "../src/db";
import { startEmailWorker } from "../src/jobs/email.worker";
import { relayOutboxEvents } from "../src/jobs/outbox-relay";
import { createQueues, publishOutboxEvent } from "../src/jobs/queues";
import { startRefundWorker } from "../src/jobs/refund.worker";
import { paymentProvider, TemporaryPaymentProviderError } from "../src/providers/payment.provider";
import { resetDatabase } from "./helpers/database";
import { waitFor } from "./helpers/wait";

const MAILPIT_API = `http://${config.SMTP_HOST}:8025/api/v1`;

const app = createApp();
let queues: ReturnType<typeof createQueues>;
let workers: Worker[];
let customerEmail: string;

async function mailpitSubjectsTo(address: string): Promise<string[]> {
  const res = await fetch(`${MAILPIT_API}/search?query=${encodeURIComponent(`to:"${address}"`)}`);
  const body = (await res.json()) as { messages: { Subject: string }[] };
  return body.messages.map((message) => message.Subject).sort();
}

async function deleteMailpitMessagesTo(address: string) {
  await fetch(`${MAILPIT_API}/search?query=${encodeURIComponent(`to:"${address}"`)}`, { method: "DELETE" });
}

function asCustomer(req: request.Test) {
  return req.set(CUSTOMER_EMAIL_HEADER, customerEmail);
}

async function placePayAndRequestRefund() {
  const placed = await asCustomer(request(app).post("/api/orders")).send({ items: [{ productId: "prd_004", quantity: 1 }] });
  await asCustomer(request(app).post(`/api/orders/${placed.body.id}/payments`)).send({ outcome: "SUCCESS" });
  const refund = await asCustomer(request(app).post(`/api/orders/${placed.body.id}/refund`)).send();
  expect(refund.status).toBe(202);
  return refund.body as { id: string; number: number };
}

async function relayUntil(check: () => Promise<boolean>) {
  await waitFor(async () => {
    await relayOutboxEvents((event) => publishOutboxEvent(queues, event));
    return check();
  }, 8_000);
}

async function orderDetails(orderId: string) {
  return (await asCustomer(request(app).get(`/api/orders/${orderId}`))).body;
}

beforeAll(() => {
  queues = createQueues();
  workers = [startEmailWorker(), startRefundWorker()];
});
beforeEach(async () => {
  await resetDatabase();
  await Promise.all(Object.values(queues).map((queue) => queue.obliterate({ force: true })));
  customerEmail = `oliver+refund-e2e-${randomUUID()}@example.com`;
  await prisma.customer.update({ where: { id: "cus_001" }, data: { email: customerEmail } });
});
afterEach(async () => {
  vi.restoreAllMocks();
  await deleteMailpitMessagesTo(customerEmail);
});
afterAll(async () => {
  await Promise.all(workers.map((worker) => worker.close()));
  await Promise.all(Object.values(queues).map((queue) => queue.close()));
  await prisma.$disconnect();
});

describe("refund, end to end (Redis + BullMQ + Mailpit)", () => {
  it("refunds the order in the background and emails the customer once", async () => {
    const order = await placePayAndRequestRefund();

    await relayUntil(async () => (await orderDetails(order.id)).refundEmail?.status === "SENT");

    expect(await orderDetails(order.id)).toMatchObject({
      paymentStatus: "REFUNDED",
      orderStatus: "REFUNDED",
      confirmationEmail: { status: "SENT" },
      refundEmail: { status: "SENT" },
    });
    expect((await prisma.product.findUniqueOrThrow({ where: { id: "prd_004" } })).inStock).toBe(1);
    expect(await mailpitSubjectsTo(customerEmail)).toEqual([
      `Order #${order.number} confirmed`,
      `Refund for order #${order.number}`,
    ]);
  });

  it("retries the refund after a temporary provider outage", async () => {
    const refund = vi
      .spyOn(paymentProvider, "refund")
      .mockRejectedValueOnce(new TemporaryPaymentProviderError("Payment provider unavailable (simulated)"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const order = await placePayAndRequestRefund();

    await relayUntil(async () => (await orderDetails(order.id)).refundEmail?.status === "SENT");

    expect(refund).toHaveBeenCalledTimes(2);
    expect((await orderDetails(order.id)).paymentStatus).toBe("REFUNDED");
    expect(await mailpitSubjectsTo(customerEmail)).toContain(`Refund for order #${order.number}`);
  });
});
