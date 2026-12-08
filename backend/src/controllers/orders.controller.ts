import type { RequestHandler } from "express";
import { createOrderRequestSchema, paymentRequestSchema, quoteRequestSchema } from "@fena/shared";
import { currentCustomer } from "../middleware/customer-identity";
import { validate } from "../middleware/validate";
import { getOrder, listOrders, placeOrder } from "../services/order.service";
import { payOrder } from "../services/payment.service";
import { quoteOrder } from "../services/quote.service";
import { requestRefund } from "../services/refund.service";

export const quote: RequestHandler = async (req, res) => {
  const body = validate(quoteRequestSchema, req.body);
  res.json(await quoteOrder(currentCustomer(res), body));
};

export const create: RequestHandler = async (req, res) => {
  const body = validate(createOrderRequestSchema, req.body);
  res.status(201).json(await placeOrder(currentCustomer(res), body));
};

export const show: RequestHandler<{ id: string }> = async (req, res) => {
  res.json(await getOrder(currentCustomer(res), req.params.id));
};

export const list: RequestHandler = async (_req, res) => {
  res.json(await listOrders(currentCustomer(res)));
};

export const pay: RequestHandler<{ id: string }> = async (req, res) => {
  const body = validate(paymentRequestSchema, req.body);
  res.status(201).json(await payOrder(currentCustomer(res), req.params.id, body.outcome));
};

export const refund: RequestHandler<{ id: string }> = async (req, res) => {
  res.status(202).json(await requestRefund(currentCustomer(res), req.params.id));
};
