import type { ErrorRequestHandler, RequestHandler } from "express";
import { Prisma } from "@fena/database";
import type { ApiErrorBody } from "@fena/shared";
import { AppError, NotFoundError } from "../errors/app-error";

const RETRYABLE_PRISMA_ERRORS = ["P2028", "P2034"];

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new NotFoundError(`Route ${req.method} ${req.path} not found`));
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) {
    const body: ApiErrorBody = {
      error: { code: err.code, message: err.message, details: err.details },
    };
    res.status(err.status).json(body);
    return;
  }

  if (err instanceof SyntaxError && "body" in err) {
    const body: ApiErrorBody = { error: { code: "INVALID_JSON", message: "Malformed JSON body" } };
    res.status(400).json(body);
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError && RETRYABLE_PRISMA_ERRORS.includes(err.code)) {
    console.warn("Retryable database error:", err.code, err.message);
    const body: ApiErrorBody = {
      error: { code: "TRY_AGAIN", message: "The shop is very busy right now. Please try again in a moment." },
    };
    res.status(503).set("Retry-After", "1").json(body);
    return;
  }

  console.error("Unhandled error:", err);
  const body: ApiErrorBody = { error: { code: "INTERNAL_ERROR", message: "Something went wrong" } };
  res.status(500).json(body);
};
