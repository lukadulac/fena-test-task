import { useQuery } from "@tanstack/react-query";
import type { ProductsResponse } from "@fena/shared";
import { apiFetch } from "../lib/api";
import { useCustomerEmail } from "../lib/session";

export function useProducts() {
  const email = useCustomerEmail();
  return useQuery({
    queryKey: ["products", email],
    queryFn: () => apiFetch<ProductsResponse>("/products"),
    enabled: email !== null,
  });
}
