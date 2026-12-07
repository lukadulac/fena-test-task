import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CUSTOMER_EMAIL_HEADER } from "@fena/shared";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { createQueues, JOB_NAMES } from "../src/jobs/queues";
import { redriveFailedConfirmations } from "../src/jobs/redrive-emails";
import { resetDatabase } from "./helpers/database";

const OLIVER = "oliver.bennett@example.com";

const app = createApp();
let queues: ReturnType<typeof createQueues>;

async function paidOrderWithConfirmation(productId: string, status: "PENDING" | "SENT" | "FAILED") {
  const placed = await request(app)
    .post("/api/orders")
    .set(CUSTOMER_EMAIL_HEADER, OLIVER)
    .send({ items: [{ productId, quantity: 1 }] });
  await request(app).post(`/api/orders/${placed.body.id}/payments`).set(CUSTOMER_EMAIL_HEADER, OLIVER).send({ outcome: "SUCCESS" });
  await prisma.notification.updateMany({ where: { orderId: placed.body.id }, data: { status, attempts: 5 } });
  return placed.body.id as string;
}

beforeAll(() => {
  queues = createQueues();
});
beforeEach(async () => {
  await resetDatabase();
  await Promise.all(Object.values(queues).map((queue) => queue.obliterate({ force: true })));
});
afterAll(async () => {
  await Promise.all(Object.values(queues).map((queue) => queue.close()));
  await prisma.$disconnect();
});

describe("redriveFailedConfirmations", () => {
  it("puts failed confirmations back to PENDING and queues them again", async () => {
    const failed = await paidOrderWithConfirmation("prd_002", "FAILED");
    const sent = await paidOrderWithConfirmation("prd_003", "SENT");

    expect(await redriveFailedConfirmations(queues)).toBe(1);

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
    await redriveFailedConfirmations(queues);
    await prisma.notification.updateMany({ where: { orderId: failed }, data: { status: "FAILED" } });

    expect(await redriveFailedConfirmations(queues)).toBe(1);

    expect(await queues.emails.count()).toBe(2);
  });

  it("does nothing when no confirmation has failed", async () => {
    await paidOrderWithConfirmation("prd_002", "PENDING");

    expect(await redriveFailedConfirmations(queues)).toBe(0);
    expect(await queues.emails.count()).toBe(0);
  });
});
