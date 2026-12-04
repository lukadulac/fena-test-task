import { Router } from "express";
import type { HealthResponse } from "@fena/shared";

// Mounts all API routes under /api (see app.ts).
// Feature routers (orders, payments, ...) will be added here.
export const apiRouter = Router();

apiRouter.get("/health", (_req, res) => {
  const body: HealthResponse = { status: "ok" };
  res.json(body);
});
