import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { MeResponse } from "@fena/shared";
import { apiFetch } from "../lib/api";
import { clearCustomerEmail, useCustomerEmail } from "../lib/session";

export function meQueryKey(email: string) {
  return ["me", email] as const;
}

export function fetchMe(email: string): Promise<MeResponse> {
  return apiFetch<MeResponse>("/me", { email });
}

export function useMe() {
  const email = useCustomerEmail();
  return useQuery({
    queryKey: meQueryKey(email ?? ""),
    queryFn: () => apiFetch<MeResponse>("/me"),
    enabled: email !== null,
    staleTime: 60_000,
  });
}

export function useChangeCustomer() {
  const queryClient = useQueryClient();
  return () => {
    clearCustomerEmail();
    queryClient.clear();
  };
}
