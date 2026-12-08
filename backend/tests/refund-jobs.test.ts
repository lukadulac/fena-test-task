import request from "supertest";
import { UnrecoverableError, type Worker } from "bullmq";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CUSTOMER_EMAIL_HEADER } from "@fena/shared";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { relayOutboxEvents } from "../src/jobs/outbox-relay";
import { createQueues, JOB_NAMES, publishOutboxEvent } from "../src/jobs/queues";
import { startRefundWorker } from "../src/jobs/refund.worker";
import { sendRefundConfirmation } from "../src/jobs/send-email.job";
import { emailProvider, TemporaryEmailError } from "../src/providers/email.provider";
import { paymentProvider, TemporaryPaymentProviderError } from "../src/providers/payment.provider";
import { processRefund } from "../src/services/refund.service";
import { resetDatabase } from "./helpers/database";
import { waitFor } from "./helpers/wait";

const AOIFE = "aoife.murphy@example.com";

const app = createApp();
let queues: ReturnType<typeof createQueues>;
let worker: Worker | undefined;

const relay = () => relayOutboxEvents((event) => publishOutboxEvent(queues, event));

async function paidAoifeOrderWithRefundRequested(): Promise<string> {
  const placed = await request(app)
    .post("/api/orders")
    .set(CUSTOMER_EMAIL_HEADER, AOIFE)
    .send({ items: [{ productId: "prd_001", quantity: 1 }, { productId: "prd_003", quantity: 1 }], couponCode: "HOME15" });
  expect(placed.status).toBe(201);
  await request(app).post(`/api/orders/${placed.body.id}/payments`).set(CUSTOMER_EMAIL_HEADER, AOIFE).send({ outcome: "SUCCESS" });
  const refund = await request(app).post(`/api/orders/${placed.body.id}/refund`).set(CUSTOMER_EMAIL_HEADER, AOIFE).send();
  expect(refund.status).toBe(202);
  await prisma.outboxEvent.updateMany({ where: { type: "ORDER_PAID" }, data: { publishedAt: new Date() } });
  return placed.body.id;
}

function refundNotification(orderId: string) {
  return prisma.notification.findUniqueOrThrow({ where: { orderId_type: { orderId, type: "REFUND_CONFIRMATION" } } });
}

beforeAll(() => {
  queues = createQueues();
});
beforeEach(async () => {
  await resetDatabase();
  await Promise.all(Object.values(queues).map((queue) => queue.obliterate({ force: true })));
});
afterEach(async () => {
  vi.restoreAllMocks();
  await worker?.close();
  worker = undefined;
});
afterAll(async () => {
  await Promise.all(Object.values(queues).map((queue) => queue.close()));
  await prisma.$disconnect();
});

describe("outbox relay – refund events", () => {
  it("turns a REFUND_REQUESTED event into one refund job with retries", async () => {
    const orderId = await paidAoifeOrderWithRefundRequested();
    const event = await prisma.outboxEvent.findFirstOrThrow({ where: { type: "REFUND_REQUESTED" } });

    expect(await relay()).toBe(1);

    const jobs = await queues.refunds.getJobs(["waiting", "delayed", "active"]);
    expect(jobs.map((job) => ({ id: job.id, name: job.name, data: job.data }))).toEqual([
      { id: event.id, name: JOB_NAMES.processRefund, data: { orderId } },
    ]);
    expect(jobs[0]?.opts).toMatchObject({ attempts: 5, backoff: { type: "exponential", delay: 20 } });
    expect(await relay()).toBe(0);
  });

  it("turns an ORDER_REFUNDED event into one refund email job", async () => {
    const orderId = await paidAoifeOrderWithRefundRequested();
    await relay();
    await processRefund(orderId);
    const event = await prisma.outboxEvent.findFirstOrThrow({ where: { type: "ORDER_REFUNDED" } });

    expect(await relay()).toBe(1);

    const jobs = await queues.emails.getJobs(["waiting", "delayed", "active"]);
    expect(jobs.map((job) => ({ id: job.id, name: job.name, data: job.data }))).toEqual([
      { id: event.id, name: JOB_NAMES.sendRefundConfirmation, data: { orderId } },
    ]);
  });
});

describe("refund worker", () => {
  it("refunds the order and retries after a temporary provider failure", async () => {
    const orderId = await paidAoifeOrderWithRefundRequested();
    const refund = vi.spyOn(paymentProvider, "refund").mockRejectedValueOnce(new TemporaryPaymentProviderError("Provider down"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    worker = startRefundWorker();

    await relay();
    await waitFor(async () => (await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).paymentStatus === "REFUNDED");

    expect(refund).toHaveBeenCalledTimes(2);
  });
});

describe("sendRefundConfirmation", () => {
  const firstOfFive = { number: 1, maxAttempts: 5 };

  it("sends one HTML email with the refunded amount and the lines, without attachments", async () => {
    const orderId = await paidAoifeOrderWithRefundRequested();
    await processRefund(orderId);
    const send = vi.spyOn(emailProvider, "send").mockResolvedValue();

    expect(await sendRefundConfirmation(orderId, firstOfFive)).toBe("SENT");

    expect(send).toHaveBeenCalledTimes(1);
    const message = send.mock.calls[0]![0];
    expect(message).toMatchObject({ to: AOIFE, subject: "Refund for order #1", attachments: [] });
    expect(message.html).toContain("€1,035.22");
    expect(message.html).toContain("Oak Dining Table");
    expect(message.html.match(/HOME15/g)).toHaveLength(1);
    expect(message.html).toContain("HOME15</strong> (15% off furniture) was used for this order and is not returned.");
    expect(await refundNotification(orderId)).toMatchObject({ status: "SENT", attempts: 1, sentAt: expect.any(Date) });
  });

  it("never sends the refund email twice", async () => {
    const orderId = await paidAoifeOrderWithRefundRequested();
    await processRefund(orderId);
    const send = vi.spyOn(emailProvider, "send").mockResolvedValue();
    await sendRefundConfirmation(orderId, firstOfFive);

    expect(await sendRefundConfirmation(orderId, { number: 2, maxAttempts: 5 })).toBe("ALREADY_SENT");

    expect(send).toHaveBeenCalledTimes(1);
  });

  it("keeps a temporary failure PENDING and fails a permanent one at once, without touching the refund", async () => {
    const orderId = await paidAoifeOrderWithRefundRequested();
    await processRefund(orderId);
    vi.spyOn(emailProvider, "send")
      .mockRejectedValueOnce(new TemporaryEmailError("Simulated email outage"))
      .mockRejectedValueOnce(Object.assign(new Error("550 Mailbox does not exist"), { responseCode: 550 }));

    await expect(sendRefundConfirmation(orderId, firstOfFive)).rejects.toThrow("Simulated email outage");
    expect((await refundNotification(orderId)).status).toBe("PENDING");

    await expect(sendRefundConfirmation(orderId, { number: 2, maxAttempts: 5 })).rejects.toBeInstanceOf(UnrecoverableError);
    expect(await refundNotification(orderId)).toMatchObject({ status: "FAILED", attempts: 2 });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).paymentStatus).toBe("REFUNDED");
  });
});
