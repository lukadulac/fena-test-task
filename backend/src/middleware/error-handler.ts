import type { ErrorRequestHandler, RequestHandler } from "express";
import type { ApiErrorBody } from "@fena/shared";
import { AppError, NotFoundError } from "../errors/app-error";

/** Unknown routes → 404 in the standard error shape. */
export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new NotFoundError(`Route ${req.method} ${req.path} not found`));
};

/**
 * Single place where errors become HTTP responses.
 * Express 5 forwards errors thrown in async handlers here automatically.
 */
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) {
    const body: ApiErrorBody = {
      error: { code: err.code, message: err.message, details: err.details },
    };
    res.status(err.status).json(body);
    return;
  }

  // Malformed JSON body (thrown by express.json()).
  if (err instanceof SyntaxError && "body" in err) {
    const body: ApiErrorBody = { error: { code: "INVALID_JSON", message: "Malformed JSON body" } };
    res.status(400).json(body);
    return;
  }

  console.error("Unhandled error:", err);
  const body: ApiErrorBody = { error: { code: "INTERNAL_ERROR", message: "Something went wrong" } };
  res.status(500).json(body);
};
