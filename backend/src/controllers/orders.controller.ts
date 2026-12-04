import type { RequestHandler } from "express";
import { quoteRequestSchema } from "@fena/shared";
import { currentCustomer } from "../middleware/customer-identity";
import { validate } from "../middleware/validate";
import { quoteOrder } from "../services/quote.service";

/** POST /api/orders/quote – order review without saving anything. */
export const quote: RequestHandler = async (req, res) => {
  const body = validate(quoteRequestSchema, req.body);
  res.json(await quoteOrder(currentCustomer(res), body));
};
