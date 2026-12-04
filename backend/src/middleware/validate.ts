import { z } from "zod";
import { ValidationError } from "../errors/app-error";

/**
 * Parse untrusted input (body, params, query) with a Zod schema.
 * Used in controllers; throws ValidationError (→ 400) on invalid input.
 */
export function validate<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ValidationError("Invalid request", z.flattenError(result.error));
  }
  return result.data;
}
