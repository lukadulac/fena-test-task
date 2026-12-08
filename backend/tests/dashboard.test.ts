import request from "supertest";
import type { AddressInfo } from "node:net";
import { once } from "node:events";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { createDashboardApp, startDashboard } from "../src/jobs/dashboard";
import { createQueues } from "../src/jobs/queues";
import { waitFor } from "./helpers/wait";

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

  it("lists the maintenance, emails and refunds queues", async () => {
    const res = await request(createDashboardApp(queues)).get("/queues/api/queues");

    expect(res.status).toBe(200);
    expect(res.body.queues.map((queue: { name: string }) => queue.name).sort()).toEqual(["emails", "maintenance", "refunds"]);
  });

  it("is not reachable through the public API", async () => {
    const res = await request(createApp()).get("/queues");

    expect(res.status).toBe(404);
  });

  it("lets a second worker on the same machine run without a dashboard when the port is taken", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const first = startDashboard(queues, 0);
    await once(first, "listening");
    const port = (first.address() as AddressInfo).port;

    startDashboard(queues, port);
    await waitFor(async () => warn.mock.calls.length > 0);

    expect(warn).toHaveBeenCalledWith(expect.stringContaining(`port ${port}`));
    first.close();
    warn.mockRestore();
  });
});
