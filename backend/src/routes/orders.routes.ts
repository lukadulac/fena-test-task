import { Router } from "express";
import * as ordersController from "../controllers/orders.controller";
import { requireCustomer } from "../middleware/customer-identity";

export const ordersRouter = Router();

ordersRouter.post("/quote", requireCustomer, ordersController.quote);
ordersRouter.post("/", requireCustomer, ordersController.create);
ordersRouter.get("/", requireCustomer, ordersController.list);
ordersRouter.get("/:id", requireCustomer, ordersController.show);
ordersRouter.post("/:id/payments", requireCustomer, ordersController.pay);
ordersRouter.post("/:id/refund", requireCustomer, ordersController.refund);
