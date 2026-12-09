import type { CouponInfo, Currency, ProductCategory, QuoteLine } from "@fena/shared";
import { formatCategory, formatMoney, formatVatRate } from "../lib/format";
import { ProductThumb } from "./ProductTile";
import { QuantityStepper } from "./QuantityStepper";
import { Skeleton } from "./States";

interface CartLineProps {
  name: string;
  category: ProductCategory | null;
  quantity: number;
  limit: number;
  line: QuoteLine | undefined;
  currency: Currency | undefined;
  vatRateBps: number | undefined;
  coupon: CouponInfo | null;
  updating: boolean;
  problem?: string;
  onQuantityChange: (quantity: number) => void;
  onRemove: () => void;
}

function Figure({
  label,
  value,
  loading,
  className = "",
  valueClassName = "text-sm font-semibold",
}: {
  label: string;
  value: string | undefined;
  loading: boolean;
  className?: string;
  valueClassName?: string;
}) {
  return (
    <div className={className}>
      <dt className="text-xs text-slate-600">{label}</dt>
      <dd className={`m-0 mt-0.5 tabular-nums ${valueClassName}`}>
        {loading ? <Skeleton className="inline-block h-3.5 w-16 rounded-md" /> : (value ?? "–")}
      </dd>
    </div>
  );
}

export function CartLine({
  name,
  category,
  quantity,
  limit,
  line,
  currency,
  vatRateBps,
  coupon,
  updating,
  problem,
  onQuantityChange,
  onRemove,
}: CartLineProps) {
  const shown = !updating && line && currency ? line : undefined;
  const money = (minor: number) => formatMoney(minor, currency!);
  const hasDiscount = shown !== undefined && shown.discountMinor > 0;

  return (
    <article
      className={`flex flex-col gap-3.5 rounded-[14px] bg-white p-4 lg:gap-4 lg:p-5 ${problem ? "border-2 border-red-300" : "border border-slate-200"}`}
    >
      <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:gap-4">
        <div className="flex min-w-0 flex-1 items-center gap-3 lg:gap-4">
          <ProductThumb name={name} category={category} />
          <div className="flex min-w-0 flex-col gap-0.5 lg:gap-1">
            <h2 className="m-0 text-base font-semibold">{name}</h2>
            <p className="m-0 text-sm text-slate-600">
              {line && currency ? `${formatMoney(line.unitPriceMinor, currency)} each, excl. VAT` : "Price not available"}
              <span className="hidden lg:inline"> · {formatCategory(category)}</span>
            </p>
          </div>
        </div>
        <div className="flex items-center justify-between gap-4">
          <QuantityStepper value={quantity} max={limit} onChange={onQuantityChange} label={`Quantity, ${name}`} />
          <button
            type="button"
            onClick={onRemove}
            className="min-h-11 cursor-pointer rounded-[10px] border-0 bg-transparent px-2 text-[15px] font-semibold text-danger hover:bg-red-50 lg:px-2.5"
          >
            Remove
          </button>
        </div>
      </div>
      {problem && (
        <p role="alert" className="m-0 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
          {problem}
        </p>
      )}
      <dl className="m-0 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 lg:grid-cols-4 lg:pt-3.5">
        <Figure label="Net" loading={updating} value={shown && money(shown.netMinor)} />
        <Figure
          label={hasDiscount && coupon ? `Discount · ${coupon.code}` : "Discount"}
          loading={updating}
          value={hasDiscount ? `−${money(shown.discountMinor)}` : undefined}
          valueClassName={`text-sm font-semibold ${hasDiscount ? "text-accent" : "text-slate-600"}`}
        />
        <Figure
          label={vatRateBps === undefined ? "VAT" : `VAT ${formatVatRate(vatRateBps)}`}
          loading={updating}
          value={shown && money(shown.vatMinor)}
        />
        <Figure
          label="Line total"
          loading={updating}
          value={shown && money(shown.totalMinor)}
          className="lg:text-right"
          valueClassName="text-base font-bold"
        />
      </dl>
    </article>
  );
}
