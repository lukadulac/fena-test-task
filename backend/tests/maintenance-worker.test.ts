import request from "supertest";
import type { Queue, Worker } from "bullmq";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CUSTOMER_EMAIL_HEADER } from "@fena/shared";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { startEmailWorker } from "../src/jobs/email.worker";
import { startMaintenanceWorker } from "../src/jobs/maintenance.worker";
import { createQueues, EXPIRE_ORDERS_EVERY_MS, JOB_NAMES, RELAY_OUTBOX_EVERY_MS, registerSchedulers } from "../src/jobs/queues";
import { resetDatabase } from "./helpers/database";
import { waitFor } from "./helpers/wait";

const app = createApp();

let queues: ReturnType<typeof createQueues>;
let worker: Worker | undefined;

async function emptyQueue(queue: Queue) {
  await queue.obliterate({ force: true });
}

beforeAll(() => {
  queues = createQueues();
});
beforeEach(async () => {
  await resetDatabase();
  await emptyQueue(queues.maintenance);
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

describe("maintenance queue", () => {
  it("schedules expiry every 15 s and the outbox relay every 2 s, once, even when registered again after a restart", async () => {
    await registerSchedulers(queues);
    await registerSchedulers(queues);

    const schedulers = await queues.maintenance.getJobSchedulers();

    expect(schedulers.map(({ key, every }) => ({ key, every })).sort((a, b) => a.key.localeCompare(b.key))).toEqual([
      { key: JOB_NAMES.expireOrders, every: 15_000 },
      { key: JOB_NAMES.relayOutbox, every: 2_000 },
    ]);
    expect(EXPIRE_ORDERS_EVERY_MS).toBe(15_000);
    expect(RELAY_OUTBOX_EVERY_MS).toBe(2_000);
  });

  it("expires an overdue order in the background, with no request from the customer", async () => {
    const placed = await request(app)
      .post("/api/orders")
      .set(CUSTOMER_EMAIL_HEADER, "oliver.bennett@example.com")
      .send({ items: [{ productId: "prd_004", quantity: 1 }] });
    await prisma.order.update({ where: { id: placed.body.id }, data: { expiresAt: new Date(Date.now() - 1_000) } });

    worker = startMaintenanceWorker(queues);
    await queues.maintenance.add(JOB_NAMES.expireOrders, {});

    await waitFor(async () => {
      const order = await prisma.order.findUniqueOrThrow({ where: { id: placed.body.id } });
      return order.paymentStatus === "EXPIRED";
    });
    expect((await prisma.product.findUniqueOrThrow({ where: { id: "prd_004" } })).inStock).toBe(1);
  });

  it("logs Redis connection errors with the name of the queue or worker that hit them", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    worker = startMaintenanceWorker(queues);
    const emailWorker = startEmailWorker();
    const redisDown = new Error("connect ECONNREFUSED 127.0.0.1:6379");

    try {
      worker.emit("error", redisDown);
      emailWorker.emit("error", redisDown);
      queues.maintenance.emit("error", redisDown);
      queues.emails.emit("error", redisDown);
    } finally {
      await emailWorker.close();
    }

    expect(logged.mock.calls.map(([message]) => message)).toEqual([
      "Worker maintenance: connect ECONNREFUSED 127.0.0.1:6379",
      "Worker emails: connect ECONNREFUSED 127.0.0.1:6379",
      "Queue maintenance: connect ECONNREFUSED 127.0.0.1:6379",
      "Queue emails: connect ECONNREFUSED 127.0.0.1:6379",
    ]);
  });
});
