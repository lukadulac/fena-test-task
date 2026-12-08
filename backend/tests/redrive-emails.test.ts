import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CUSTOMER_EMAIL_HEADER } from "@fena/shared";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { createQueues, JOB_NAMES } from "../src/jobs/queues";
import { redriveFailedEmails } from "../src/jobs/redrive-emails";
import { processRefund } from "../src/services/refund.service";
import { resetDatabase } from "./helpers/database";

const OLIVER = "oliver.bennett@example.com";

const app = createApp();
let queues: ReturnType<typeof createQueues>;

async function paidOrderWithConfirmation(productId: string, status: "PENDING" | "SENT" | "FAILED", minutesAgo = 0) {
  const placed = await request(app)
    .post("/api/orders")
    .set(CUSTOMER_EMAIL_HEADER, OLIVER)
    .send({ items: [{ productId, quantity: 1 }] });
  await request(app).post(`/api/orders/${placed.body.id}/payments`).set(CUSTOMER_EMAIL_HEADER, OLIVER).send({ outcome: "SUCCESS" });
  await prisma.notification.updateMany({
    where: { orderId: placed.body.id },
    data: { status, attempts: 5, createdAt: new Date(Date.now() - minutesAgo * 60_000) },
  });
  return placed.body.id as string;
}

beforeAll(() => {
  queues = createQueues();
});
beforeEach(async () => {
  await resetDatabase();
  await Promise.all(Object.values(queues).map((queue) => queue.obliterate({ force: true })));
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  await Promise.all(Object.values(queues).map((queue) => queue.close()));
  await prisma.$disconnect();
});

describe("redriveFailedEmails", () => {
  it("re-queues a failed refund email as a refund email job", async () => {
    const orderId = await paidOrderWithConfirmation("prd_002", "SENT");
    await request(app).post(`/api/orders/${orderId}/refund`).set(CUSTOMER_EMAIL_HEADER, OLIVER).send();
    await processRefund(orderId);
    await prisma.notification.updateMany({ where: { orderId, type: "REFUND_CONFIRMATION" }, data: { status: "FAILED" } });

    expect(await redriveFailedEmails(queues)).toBe(1);

    const jobs = await queues.emails.getJobs(["waiting", "delayed", "active"]);
    expect(jobs.map((job) => ({ name: job.name, data: job.data }))).toEqual([
      { name: JOB_NAMES.sendRefundConfirmation, data: { orderId } },
    ]);
    expect(await prisma.notification.findUniqueOrThrow({ where: { orderId_type: { orderId, type: "REFUND_CONFIRMATION" } } })).toMatchObject({
      status: "PENDING",
    });
  });

  it("puts failed confirmations back to PENDING and queues them again", async () => {
    const failed = await paidOrderWithConfirmation("prd_002", "FAILED");
    const sent = await paidOrderWithConfirmation("prd_003", "SENT");

    expect(await redriveFailedEmails(queues)).toBe(1);

    const notifications = await prisma.notification.findMany({ select: { orderId: true, status: true, attempts: true } });
    expect(notifications).toEqual(
      expect.arrayContaining([
        { orderId: failed, status: "PENDING", attempts: 5 },
        { orderId: sent, status: "SENT", attempts: 5 },
      ]),
    );

    const jobs = await queues.emails.getJobs(["waiting", "delayed", "active"]);
    expect(jobs.map((job) => ({ name: job.name, data: job.data }))).toEqual([
      { name: JOB_NAMES.sendOrderConfirmation, data: { orderId: failed } },
    ]);
    expect(jobs[0]?.opts.attempts).toBe(5);
  });

  it("can be run again later for the same order (new job id, not deduplicated against the old failed job)", async () => {
    const failed = await paidOrderWithConfirmation("prd_002", "FAILED");
    await redriveFailedEmails(queues);
    await prisma.notification.updateMany({ where: { orderId: failed }, data: { status: "FAILED" } });

    expect(await redriveFailedEmails(queues)).toBe(1);

    expect(await queues.emails.count()).toBe(2);
  });

  it("does nothing when no confirmation has failed", async () => {
    await paidOrderWithConfirmation("prd_002", "PENDING");

    expect(await redriveFailedEmails(queues)).toBe(0);
    expect(await queues.emails.count()).toBe(0);
  });

  it("also re-queues a confirmation stuck in PENDING for more than 15 minutes, but not a recent one", async () => {
    const stuck = await paidOrderWithConfirmation("prd_002", "PENDING", 20);
    await paidOrderWithConfirmation("prd_003", "PENDING", 1);

    expect(await redriveFailedEmails(queues)).toBe(1);

    const jobs = await queues.emails.getJobs(["waiting", "delayed", "active"]);
    expect(jobs.map((job) => job.data)).toEqual([{ orderId: stuck }]);
  });

  it("does not overwrite a FAILED status written by a job that fails right after being queued", async () => {
    const failed = await paidOrderWithConfirmation("prd_002", "FAILED");
    const add = queues.emails.add.bind(queues.emails);
    vi.spyOn(queues.emails, "add").mockImplementation(async (...args) => {
      const job = await add(...args);
      await prisma.notification.updateMany({ where: { orderId: failed }, data: { status: "FAILED", lastError: "550 Mailbox does not exist" } });
      return job;
    });

    await redriveFailedEmails(queues);

    expect(await prisma.notification.findFirstOrThrow({ where: { orderId: failed } })).toMatchObject({
      status: "FAILED",
      lastError: "550 Mailbox does not exist",
    });
  });

  it("keeps the confirmation FAILED when it cannot be queued (Redis unavailable)", async () => {
    const failed = await paidOrderWithConfirmation("prd_002", "FAILED");
    vi.spyOn(queues.emails, "add").mockRejectedValue(new Error("Redis connection lost"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await redriveFailedEmails(queues)).toBe(0);

    expect((await prisma.notification.findFirstOrThrow({ where: { orderId: failed } })).status).toBe("FAILED");
  });
});
