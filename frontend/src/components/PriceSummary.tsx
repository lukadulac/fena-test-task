import type { ReactNode } from "react";
import type { Currency, MoneyAmounts } from "@fena/shared";
import { formatMoney, formatVatRate } from "../lib/format";
import { Spinner } from "./Button";
import { Skeleton } from "./States";

interface PriceSummaryProps {
  totals: MoneyAmounts | undefined;
  currency: Currency | undefined;
  vatRateBps: number | undefined;
  updating?: boolean;
  unavailable?: boolean;
  children?: ReactNode;
  heading?: string | null;
  totalLabel?: string;
}

function Row({
  label,
  value,
  loading,
  skeleton,
  valueClassName = "",
}: {
  label: string;
  value: string | null;
  loading: boolean;
  skeleton: string;
  valueClassName?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-[15px]">
      <span className="text-slate-600">{label}</span>
      {loading ? (
        <Skeleton className={`inline-block rounded-md ${skeleton}`} />
      ) : (
        <span className={`tabular-nums ${valueClassName}`}>{value ?? "–"}</span>
      )}
    </div>
  );
}

export function PriceSummary({
  totals,
  currency,
  vatRateBps,
  updating = false,
  unavailable = false,
  children,
  heading = "Order summary",
  totalLabel = "Total",
}: PriceSummaryProps) {
  const amounts = !updating && !unavailable && totals && currency ? totals : null;
  const money = (minor: number) => formatMoney(minor, currency!);
  const hasDiscount = amounts !== null && amounts.discountMinor > 0;
  const loading = updating || (!unavailable && amounts === null);

  return (
    <div aria-busy={updating || undefined} className="flex flex-col gap-3 lg:gap-3.5">
      {(heading !== null || updating) && (
        <div className="flex items-center justify-between gap-3">
          {heading !== null && <h2 className="m-0 text-base font-semibold">{heading}</h2>}
          {updating && (
            <span role="status" className="inline-flex items-center gap-2 text-[13px] text-accent">
              <Spinner />
              Updating prices…
            </span>
          )}
        </div>
      )}
      {children}
      <Row label="Net" loading={loading} value={amounts && money(amounts.netMinor)} skeleton="h-3.5 w-21" />
      <Row
        label="Discount"
        loading={loading}
        value={amounts && (hasDiscount ? `−${money(amounts.discountMinor)}` : money(0))}
        valueClassName={hasDiscount ? "font-semibold text-accent" : ""}
        skeleton="h-3.5 w-16"
      />
      <Row
        label={vatRateBps === undefined ? "VAT" : `VAT (${formatVatRate(vatRateBps)})`}
        loading={loading}
        value={amounts && money(amounts.vatMinor)}
        skeleton="h-3.5 w-18"
      />
      <div className="flex items-baseline justify-between gap-3 border-t border-slate-200 pt-3 lg:pt-3.5">
        <span className="text-base font-bold lg:text-[17px]">{totalLabel}</span>
        {loading ? (
          <Skeleton className="inline-block h-5.5 w-30 rounded-md" />
        ) : (
          <span className="text-xl font-bold tabular-nums lg:text-[22px]">
            {amounts ? money(amounts.totalMinor) : "–"}
          </span>
        )}
      </div>
      <p className="m-0 text-[13px] text-slate-600">Discount is applied before VAT.</p>
    </div>
  );
}
