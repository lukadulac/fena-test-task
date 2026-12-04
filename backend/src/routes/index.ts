import { Router } from "express";
import type { HealthResponse } from "@fena/shared";
import { ordersRouter } from "./orders.routes";

// Mounts all API routes under /api (see app.ts).
export const apiRouter = Router();

apiRouter.get("/health", (_req, res) => {
  const body: HealthResponse = { status: "ok" };
  res.json(body);
});

apiRouter.use("/orders", ordersRouter);
