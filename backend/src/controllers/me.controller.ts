import type { RequestHandler } from "express";
import { currentCustomer } from "../middleware/customer-identity";
import { getProfile } from "../services/customer.service";

export const me: RequestHandler = async (_req, res) => {
  res.json(await getProfile(currentCustomer(res)));
};
