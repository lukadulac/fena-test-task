import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { createDashboardApp } from "../src/jobs/dashboard";
import { createQueues } from "../src/jobs/queues";

let queues: ReturnType<typeof createQueues>;

beforeAll(() => {
  queues = createQueues();
});
afterAll(async () => {
  await Promise.all(Object.values(queues).map((queue) => queue.close()));
});

describe("Bull Board dashboard", () => {
  it("serves the dashboard page from the worker", async () => {
    const res = await request(createDashboardApp(queues)).get("/queues");

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/html");
  });

  it("lists the maintenance and emails queues", async () => {
    const res = await request(createDashboardApp(queues)).get("/queues/api/queues");

    expect(res.status).toBe(200);
    expect(res.body.queues.map((queue: { name: string }) => queue.name).sort()).toEqual(["emails", "maintenance"]);
  });

  it("is not reachable through the public API", async () => {
    const res = await request(createApp()).get("/queues");

    expect(res.status).toBe(404);
  });
});
