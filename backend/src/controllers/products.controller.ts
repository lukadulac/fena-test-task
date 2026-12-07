import type { RequestHandler } from "express";
import { currentCustomer } from "../middleware/customer-identity";
import { listProducts } from "../services/catalog.service";

export const list: RequestHandler = async (_req, res) => {
  res.json(await listProducts(currentCustomer(res)));
};
