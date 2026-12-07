import { Router } from "express";
import type { HealthResponse } from "@fena/shared";
import * as meController from "../controllers/me.controller";
import * as productsController from "../controllers/products.controller";
import { requireCustomer } from "../middleware/customer-identity";
import { ordersRouter } from "./orders.routes";

export const apiRouter = Router();

apiRouter.get("/health", (_req, res) => {
  const body: HealthResponse = { status: "ok" };
  res.json(body);
});

apiRouter.get("/me", requireCustomer, meController.me);
apiRouter.get("/products", requireCustomer, productsController.list);
apiRouter.use("/orders", ordersRouter);
