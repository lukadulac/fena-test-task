import { useQuery } from "@tanstack/react-query";
import type { HealthResponse } from "@fena/shared";
import { apiFetch } from "../lib/api";

// Placeholder page: proves the web → Vite proxy → API wiring works.
// Will be replaced by the "Shop as: email" step.
export function HomePage() {
  const health = useQuery({
    queryKey: ["health"],
    queryFn: () => apiFetch<HealthResponse>("/health"),
  });

  return (
    <section className="space-y-2">
      <h1 className="text-2xl font-semibold">Fena Shop</h1>
      <p className="text-sm text-gray-600">
        API status:{" "}
        {health.isPending ? "checking…" : health.isError ? `unreachable (${health.error.message})` : health.data.status}
      </p>
    </section>
  );
}
