import { CUSTOMER_EMAIL_HEADER, type ApiErrorBody } from "@fena/shared";
import { clearCustomerEmail, getCustomerEmail } from "./session";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export function isApiError(error: unknown, code?: string): error is ApiError {
  return error instanceof ApiError && (code === undefined || error.code === code);
}

export function isTryAgain(error: unknown): boolean {
  return isApiError(error, "TRY_AGAIN");
}

interface ApiFetchOptions {
  method?: "GET" | "POST";
  body?: unknown;
  email?: string;
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const email = options.email ?? getCustomerEmail();
  const headers: Record<string, string> = { Accept: "application/json" };
  if (email) headers[CUSTOMER_EMAIL_HEADER] = email;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "We couldn't reach the shop. Check your connection and try again.");
  }

  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ApiErrorBody | null;
    const error = new ApiError(
      res.status,
      body?.error.code ?? "UNKNOWN_ERROR",
      body?.error.message ?? `Request failed with status ${res.status}`,
      body?.error.details,
    );
    if (error.code === "CUSTOMER_NOT_FOUND" && options.email === undefined) clearCustomerEmail();
    throw error;
  }

  return (await res.json()) as T;
}
