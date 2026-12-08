import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CUSTOMER_EMAIL_HEADER } from "@fena/shared";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { createQueues, JOB_NAMES } from "../src/jobs/queues";
import { redriveStuckRefunds } from "../src/jobs/redrive-refunds";
import { resetDatabase } from "./helpers/database";

const OLIVER = "oliver.bennett@example.com";

const app = createApp();
let queues: ReturnType<typeof createQueues>;

async function paidOrder(productId: string) {
  const placed = await request(app)
    .post("/api/orders")
    .set(CUSTOMER_EMAIL_HEADER, OLIVER)
    .send({ items: [{ productId, quantity: 1 }] });
  await request(app).post(`/api/orders/${placed.body.id}/payments`).set(CUSTOMER_EMAIL_HEADER, OLIVER).send({ outcome: "SUCCESS" });
  return placed.body.id as string;
}

async function refundRequested(productId: string, minutesAgo: number) {
  const orderId = await paidOrder(productId);
  await request(app).post(`/api/orders/${orderId}/refund`).set(CUSTOMER_EMAIL_HEADER, OLIVER).send();
  await prisma.order.update({
    where: { id: orderId },
    data: { refundRequestedAt: new Date(Date.now() - minutesAgo * 60_000) },
  });
  return orderId;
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

describe("redriveStuckRefunds", () => {
  it("re-queues refunds pending for more than 15 minutes, but not recent ones or other orders", async () => {
    const stuck = await refundRequested("prd_002", 20);
    await refundRequested("prd_003", 1);
    await paidOrder("prd_001");

    expect(await redriveStuckRefunds(queues)).toBe(1);

    const jobs = await queues.refunds.getJobs(["waiting", "delayed", "active"]);
    expect(jobs.map((job) => ({ name: job.name, data: job.data }))).toEqual([
      { name: JOB_NAMES.processRefund, data: { orderId: stuck } },
    ]);
    expect(jobs[0]?.opts.attempts).toBe(5);
  });

  it("uses a new job id each time, so a refund whose job already failed can be queued again", async () => {
    await refundRequested("prd_002", 20);

    await redriveStuckRefunds(queues);
    await redriveStuckRefunds(queues);

    expect(await queues.refunds.count()).toBe(2);
  });
});
