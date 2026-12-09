import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { QuoteRequestInput, QuoteResponse } from "@fena/shared";
import { apiFetch } from "../lib/api";
import { useCustomerEmail } from "../lib/session";
import { useDebouncedValue } from "../lib/use-debounced-value";

const QUOTE_DEBOUNCE_MS = 300;

export function useQuote(request: QuoteRequestInput | null) {
  const email = useCustomerEmail();
  const requestKey = request ? JSON.stringify(request) : null;
  const debouncedKey = useDebouncedValue(requestKey, QUOTE_DEBOUNCE_MS);

  const query = useQuery({
    queryKey: ["quote", email, debouncedKey],
    queryFn: () =>
      apiFetch<QuoteResponse>("/orders/quote", { method: "POST", body: JSON.parse(debouncedKey!) as QuoteRequestInput }),
    enabled: email !== null && debouncedKey !== null,
    placeholderData: keepPreviousData,
  });

  const isUpdating = requestKey !== debouncedKey || query.isFetching;
  return { ...query, isUpdating };
}
