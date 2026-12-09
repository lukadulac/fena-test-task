import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { OrderDetails, OrdersListResponse, PaymentOutcome, QuoteRequestInput } from "@fena/shared";
import { apiFetch } from "../lib/api";
import { refundPollInterval } from "../lib/refund-progress";
import { useCustomerEmail } from "../lib/session";

export function orderQueryKey(email: string | null, id: string) {
  return ["order", email, id] as const;
}

export function useOrders() {
  const email = useCustomerEmail();
  return useQuery({
    queryKey: ["orders", email],
    queryFn: () => apiFetch<OrdersListResponse>("/orders"),
    enabled: email !== null,
  });
}

export function useOrder(id: string) {
  const email = useCustomerEmail();
  return useQuery({
    queryKey: orderQueryKey(email, id),
    queryFn: () => apiFetch<OrderDetails>(`/orders/${encodeURIComponent(id)}`),
    enabled: email !== null,
    refetchInterval: (query) => {
      const order = query.state.data;
      return order?.paymentStatus === "REFUND_PENDING"
        ? refundPollInterval(order.refundRequestedAt, order.serverTime)
        : false;
    },
  });
}

export function usePlaceOrder() {
  const email = useCustomerEmail();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: QuoteRequestInput) =>
      apiFetch<OrderDetails>("/orders", { method: "POST", body: request }),
    onSuccess: (order) => {
      queryClient.setQueryData(orderQueryKey(email, order.id), order);
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });
}

export function usePay(id: string) {
  const email = useCustomerEmail();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (outcome: PaymentOutcome) =>
      apiFetch<OrderDetails>(`/orders/${encodeURIComponent(id)}/payments`, { method: "POST", body: { outcome } }),
    onSuccess: (order) => {
      queryClient.setQueryData(orderQueryKey(email, order.id), order);
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      void queryClient.invalidateQueries({ queryKey: ["me"] });
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: orderQueryKey(email, id) });
    },
  });
}

export function useRequestRefund(id: string) {
  const email = useCustomerEmail();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<OrderDetails>(`/orders/${encodeURIComponent(id)}/refund`, { method: "POST" }),
    onSuccess: (order) => {
      queryClient.setQueryData(orderQueryKey(email, order.id), order);
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: orderQueryKey(email, id) });
    },
  });
}
