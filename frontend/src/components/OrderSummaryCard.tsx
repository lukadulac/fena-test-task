import type { OrderDetails } from "@fena/shared";
import { formatCouponScope } from "../lib/format";
import { PriceSummary } from "./PriceSummary";
import { ProductThumb } from "./ProductTile";

export function OrderSummaryCard({ order }: { order: OrderDetails }) {
  return (
    <section className="flex flex-col rounded-[14px] border border-slate-200 bg-white p-4 lg:p-6">
      <PriceSummary totals={order.totals} currency={order.currency} vatRateBps={order.vatRateBps}>
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {order.lines.map((line) => (
            <li key={line.productId} className="flex items-center gap-3">
              <ProductThumb name={line.name} category={line.category} size="sm" />
              <p className="m-0 flex-1 text-[15px]">
                {line.name} <span className="text-slate-600">× {line.quantity}</span>
              </p>
            </li>
          ))}
        </ul>
        {order.coupon && (
          <p className="m-0 text-[13px] text-slate-600">
            Coupon <b className="text-indigo-800">{order.coupon.code}</b> · {formatCouponScope(order.coupon)}
          </p>
        )}
      </PriceSummary>
    </section>
  );
}
