import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CUSTOMER_EMAIL_HEADER } from "@fena/shared";
import { createApp } from "../src/app";
import { config } from "../src/config";
import { prisma } from "../src/db";
import { relayOutboxEvents } from "../src/jobs/outbox-relay";
import { createQueues, JOB_NAMES, publishOutboxEvent } from "../src/jobs/queues";
import { resetDatabase } from "./helpers/database";

const OLIVER = "oliver.bennett@example.com";

const app = createApp();
let queues: ReturnType<typeof createQueues>;

async function placeAndPay(productId: string) {
  const placed = await request(app)
    .post("/api/orders")
    .set(CUSTOMER_EMAIL_HEADER, OLIVER)
    .send({ items: [{ productId, quantity: 1 }] });
  await request(app).post(`/api/orders/${placed.body.id}/payments`).set(CUSTOMER_EMAIL_HEADER, OLIVER).send({ outcome: "SUCCESS" });
  return placed.body.id as string;
}

const relay = () => relayOutboxEvents((event) => publishOutboxEvent(queues, event));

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

describe("relayOutboxEvents", () => {
  it("turns an ORDER_PAID event into one confirmation job and marks it published", async () => {
    const orderId = await placeAndPay("prd_002");
    const event = await prisma.outboxEvent.findFirstOrThrow({ where: { orderId } });

    expect(await relay()).toBe(1);

    const job = await queues.emails.getJob(event.id);
    expect(job?.name).toBe(JOB_NAMES.sendOrderConfirmation);
    expect(job?.data).toEqual({ orderId });
    expect(job?.opts).toMatchObject({
      attempts: 5,
      backoff: { type: "exponential", delay: config.EMAIL_RETRY_BASE_DELAY_MS },
    });
    expect((await prisma.outboxEvent.findUniqueOrThrow({ where: { id: event.id } })).publishedAt).toBeInstanceOf(Date);
  });

  it("publishes each event only once", async () => {
    await placeAndPay("prd_002");
    await placeAndPay("prd_003");

    expect(await relay()).toBe(2);
    expect(await relay()).toBe(0);

    expect(await queues.emails.count()).toBe(2);
  });

  it("does not create a second job when an event is published again (e.g. the commit failed after publishing)", async () => {
    const orderId = await placeAndPay("prd_002");
    await relay();
    await prisma.outboxEvent.updateMany({ where: { orderId }, data: { publishedAt: null } });

    expect(await relay()).toBe(1);

    expect(await queues.emails.count()).toBe(1);
  });

  it("does not let an event it cannot publish block the events behind it", async () => {
    const stuckOrderId = await placeAndPay("prd_003");
    await prisma.outboxEvent.create({
      data: { type: "REFUND_REQUESTED", orderId: stuckOrderId, createdAt: new Date(Date.now() - 60_000) },
    });
    const paidOrderId = await placeAndPay("prd_002");
    await prisma.outboxEvent.updateMany({ where: { orderId: stuckOrderId, type: "ORDER_PAID" }, data: { publishedAt: new Date() } });
    vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await relay()).toBe(1);

    const events = await prisma.outboxEvent.findMany({ select: { type: true, orderId: true, publishedAt: true } });
    expect(events.find((event) => event.type === "REFUND_REQUESTED")?.publishedAt).toBeNull();
    expect(events.find((event) => event.orderId === paidOrderId)?.publishedAt).toBeInstanceOf(Date);
  });
});
