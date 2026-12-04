import type { ApiErrorBody } from "@fena/shared";

/** Error thrown for non-2xx responses; carries the API's error code. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Thin fetch wrapper: JSON in/out, API errors turned into ApiError so the UI
 * can show `error.message` directly. Used by TanStack Query hooks.
 */
export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });

  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ApiErrorBody | null;
    throw new ApiError(
      res.status,
      body?.error.code ?? "UNKNOWN_ERROR",
      body?.error.message ?? `Request failed with status ${res.status}`,
    );
  }

  return (await res.json()) as T;
}
