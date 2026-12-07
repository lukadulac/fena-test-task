import express from "express";
import { createBullBoard } from "@bull-board/api";
import { BullMQAdapter } from "@bull-board/api/bullMQAdapter";
import { ExpressAdapter } from "@bull-board/express";
import type { Queues } from "./queues";

export const DASHBOARD_PATH = "/queues";

export function createDashboardApp(queues: Queues) {
  const serverAdapter = new ExpressAdapter();
  serverAdapter.setBasePath(DASHBOARD_PATH);
  createBullBoard({
    queues: Object.values(queues).map((queue) => new BullMQAdapter(queue)),
    serverAdapter,
  });

  const app = express();
  app.disable("x-powered-by");
  app.use(DASHBOARD_PATH, serverAdapter.getRouter());
  return app;
}
