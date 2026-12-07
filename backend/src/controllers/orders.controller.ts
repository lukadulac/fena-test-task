import type { RequestHandler } from "express";
import { createOrderRequestSchema, quoteRequestSchema } from "@fena/shared";
import { currentCustomer } from "../middleware/customer-identity";
import { validate } from "../middleware/validate";
import { placeOrder } from "../services/order.service";
import { quoteOrder } from "../services/quote.service";

export const quote: RequestHandler = async (req, res) => {
  const body = validate(quoteRequestSchema, req.body);
  res.json(await quoteOrder(currentCustomer(res), body));
};

export const create: RequestHandler = async (req, res) => {
  const body = validate(createOrderRequestSchema, req.body);
  res.status(201).json(await placeOrder(currentCustomer(res), body));
};
