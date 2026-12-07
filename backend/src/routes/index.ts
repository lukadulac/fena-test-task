import { Router } from "express";
import type { HealthResponse } from "@fena/shared";
import * as meController from "../controllers/me.controller";
import { requireCustomer } from "../middleware/customer-identity";
import { ordersRouter } from "./orders.routes";

export const apiRouter = Router();

apiRouter.get("/health", (_req, res) => {
  const body: HealthResponse = { status: "ok" };
  res.json(body);
});

apiRouter.get("/me", requireCustomer, meController.me);
apiRouter.use("/orders", ordersRouter);
