import type { RequestHandler, Response } from "express";
import type { Customer } from "@fena/database";
import { CUSTOMER_EMAIL_HEADER, customerEmailSchema } from "@fena/shared";
import { prisma } from "../db";
import { CustomerNotFoundError } from "../errors/domain-errors";
import { ValidationError } from "../errors/app-error";

declare global {
  namespace Express {
    interface Locals {
      /** Set by requireCustomer; read it with currentCustomer(res). */
      customer?: Customer;
    }
  }
}

/**
 * Identifies the customer by the X-Customer-Email header (stand-in for
 * authentication – see README). Unknown email → 404 CUSTOMER_NOT_FOUND.
 */
export const requireCustomer: RequestHandler = async (req, res, next) => {
  const parsed = customerEmailSchema.safeParse(req.get(CUSTOMER_EMAIL_HEADER));
  if (!parsed.success) {
    throw new ValidationError(`A valid ${CUSTOMER_EMAIL_HEADER} header is required`);
  }

  const customer = await prisma.customer.findUnique({ where: { email: parsed.data } });
  if (!customer) {
    throw new CustomerNotFoundError();
  }

  res.locals.customer = customer;
  next();
};

/** The customer identified by requireCustomer. Fails loudly if the route forgot the middleware. */
export function currentCustomer(res: Response): Customer {
  const { customer } = res.locals;
  if (!customer) {
    throw new Error("currentCustomer() used on a route without requireCustomer");
  }
  return customer;
}
