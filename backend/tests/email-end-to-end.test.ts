import { randomUUID } from "node:crypto";
import request from "supertest";
import type { Worker } from "bullmq";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CUSTOMER_EMAIL_HEADER } from "@fena/shared";
import { createApp } from "../src/app";
import { config } from "../src/config";
import { prisma } from "../src/db";
import { startEmailWorker } from "../src/jobs/email.worker";
import { startMaintenanceWorker } from "../src/jobs/maintenance.worker";
import { createQueues, JOB_NAMES } from "../src/jobs/queues";
import { emailProvider, SmtpEmailProvider, TemporaryEmailError } from "../src/providers/email.provider";
import { resetDatabase } from "./helpers/database";
import { waitFor } from "./helpers/wait";

const MAILPIT_API = `http://${config.SMTP_HOST}:8025/api/v1`;

const app = createApp();
let queues: ReturnType<typeof createQueues>;
let workers: Worker[];
let customerEmail: string;

interface MailpitMessage {
  Subject: string;
  Attachments: number;
}

async function mailpitMessagesTo(address: string): Promise<MailpitMessage[]> {
  const res = await fetch(`${MAILPIT_API}/search?query=${encodeURIComponent(`to:"${address}"`)}`);
  const body = (await res.json()) as { messages: MailpitMessage[] };
  return body.messages;
}

async function deleteMailpitMessagesTo(address: string) {
  await fetch(`${MAILPIT_API}/search?query=${encodeURIComponent(`to:"${address}"`)}`, { method: "DELETE" });
}

async function placeAndPay() {
  const placed = await request(app)
    .post("/api/orders")
    .set(CUSTOMER_EMAIL_HEADER, customerEmail)
    .send({ items: [{ productId: "prd_002", quantity: 1 }] });
  const paid = await request(app)
    .post(`/api/orders/${placed.body.id}/payments`)
    .set(CUSTOMER_EMAIL_HEADER, customerEmail)
    .send({ outcome: "SUCCESS" });
  return paid;
}

async function confirmation(orderId: string) {
  return prisma.notification.findUniqueOrThrow({ where: { orderId_type: { orderId, type: "ORDER_CONFIRMATION" } } });
}

beforeAll(() => {
  queues = createQueues();
  workers = [startMaintenanceWorker(queues), startEmailWorker()];
});
beforeEach(async () => {
  await resetDatabase();
  await Promise.all(Object.values(queues).map((queue) => queue.obliterate({ force: true })));
  customerEmail = `oliver+e2e-${randomUUID()}@example.com`;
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

describe("confirmation email, end to end (Redis + BullMQ + Mailpit)", () => {
  it("confirms the payment at once and delivers exactly one email after two temporary failures", async () => {
    const smtp = new SmtpEmailProvider(0);
    vi.spyOn(emailProvider, "send")
      .mockRejectedValueOnce(new TemporaryEmailError("Simulated email outage"))
      .mockRejectedValueOnce(new TemporaryEmailError("Simulated email outage"))
      .mockImplementation((message) => smtp.send(message));

    const paid = await placeAndPay();

    expect(paid.status).toBe(201);
    expect(paid.body.paymentStatus).toBe("PAID");
    expect(paid.body.confirmationEmail.status).toBe("PENDING");

    await queues.maintenance.add(JOB_NAMES.relayOutbox, {});
    await waitFor(async () => (await confirmation(paid.body.id)).status === "SENT");

    expect(await confirmation(paid.body.id)).toMatchObject({ status: "SENT", attempts: 3, lastError: null });
    const messages = await mailpitMessagesTo(customerEmail);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ Subject: `Order #${paid.body.number} confirmed`, Attachments: 1 });
    expect(await prisma.order.findUniqueOrThrow({ where: { id: paid.body.id } })).toMatchObject({
      paymentStatus: "PAID",
      orderStatus: "CONFIRMED",
    });
  });

  it("gives up after five attempts without touching the paid order", async () => {
    const send = vi.spyOn(emailProvider, "send").mockRejectedValue(new TemporaryEmailError("Simulated email outage"));

    const paid = await placeAndPay();
    await queues.maintenance.add(JOB_NAMES.relayOutbox, {});
    await waitFor(async () => (await confirmation(paid.body.id)).status === "FAILED");

    expect(send).toHaveBeenCalledTimes(5);
    expect(await confirmation(paid.body.id)).toMatchObject({ status: "FAILED", attempts: 5, lastError: "Simulated email outage" });
    expect(await mailpitMessagesTo(customerEmail)).toHaveLength(0);
    expect(await prisma.order.findUniqueOrThrow({ where: { id: paid.body.id } })).toMatchObject({
      paymentStatus: "PAID",
      orderStatus: "CONFIRMED",
    });

    const details = await request(app).get(`/api/orders/${paid.body.id}`).set(CUSTOMER_EMAIL_HEADER, customerEmail);
    expect(details.body).toMatchObject({ paymentStatus: "PAID", confirmationEmail: { status: "FAILED", sentAt: null } });
  });
});
