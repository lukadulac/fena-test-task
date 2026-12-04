import { Router } from "express";
import * as ordersController from "../controllers/orders.controller";
import { requireCustomer } from "../middleware/customer-identity";

export const ordersRouter = Router();

// requireCustomer is attached per route (not router-wide), so unknown paths
// still get the normal "route not found" 404.
ordersRouter.post("/quote", requireCustomer, ordersController.quote);
