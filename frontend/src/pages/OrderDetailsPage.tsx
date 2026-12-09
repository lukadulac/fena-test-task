import { useState } from "react";
import { Link, useParams } from "react-router";
import type { OrderDetails } from "@fena/shared";
import { useOrder, useRequestRefund } from "../api/orders";
import { Badge } from "../components/Badge";
import { Button, buttonClasses, Spinner } from "../components/Button";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { AlertCircleIcon, RefundIcon } from "../components/Icons";
import { OrderNotFound } from "../components/OrderNotFound";
import { PriceSummary } from "../components/PriceSummary";
import { ProductThumb } from "../components/ProductTile";
import { BUSY_MESSAGE, ErrorState, Skeleton } from "../components/States";
import { Timeline } from "../components/Timeline";
import { useToast } from "../components/Toast";
import { isApiError, isTryAgain } from "../lib/api";
import { formatCountry, formatCouponScope, formatDate, formatDateTime, formatMoney, formatVatRate } from "../lib/format";
import { isRefundTakingLong } from "../lib/refund-progress";
import { orderStatusText, paymentStatusBadge, paymentStatusText } from "../lib/status";
import { formatCountdown } from "../lib/time-left";
import { buildTimeline } from "../lib/timeline";
import { useOrderAgain } from "../lib/use-order-again";
import { useTimeLeft } from "../lib/use-time-left";

const PAID_STATUSES = new Set(["PAID", "REFUND_PENDING", "REFUNDED"]);

export function OrderDetailsPage() {
  const { id = "" } = useParams();
  const order = useOrder(id);
  const orderAgain = useOrderAgain();
  const refund = useRequestRefund(id);
  const toast = useToast();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [refundError, setRefundError] = useState<string | null>(null);
  const data = order.data;
  const canPay = data?.actions.includes("PAY") ?? false;
  const seconds = useTimeLeft(
    data && canPay ? { expiresAt: data.expiresAt, serverTime: data.serverTime, receivedAt: order.dataUpdatedAt } : null,
  );

  if (order.isPending) return <DetailsSkeleton />;
  if (isApiError(order.error, "ORDER_NOT_FOUND")) return <OrderNotFound />;
  if (order.isError) return <ErrorState error={order.error} onRetry={() => order.refetch()} />;

  const current = order.data;
  const badge = paymentStatusBadge(current.paymentStatus);
  const showPay = canPay && seconds !== null && seconds > 0;
  const showOrderAgain = current.paymentStatus !== "PENDING";
  const showRefund = current.actions.includes("REQUEST_REFUND");
  const total = formatMoney(current.totals.totalMinor, current.currency);

  function openRefund() {
    setRefundError(null);
    setConfirmOpen(true);
  }

  function confirmRefund() {
    refund.mutate(undefined, {
      onSuccess: () => {
        setConfirmOpen(false);
        toast({ message: "Refund requested" });
      },
      onError: (error) => {
        setConfirmOpen(false);
        setRefundError(
          isApiError(error, "ORDER_NOT_REFUNDABLE")
            ? `Order #${current.number} cannot be refunded.`
            : isTryAgain(error)
              ? BUSY_MESSAGE
              : error.message,
        );
      },
    });
  }

  return (
    <div className="flex flex-col gap-4 lg:gap-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:flex-wrap lg:items-end lg:justify-between">
        <div className="flex flex-col gap-2">
          <Link to="/orders" className="inline-flex min-h-8 items-center self-start text-sm font-semibold">
            ← My orders
          </Link>
          <div className="flex flex-wrap items-center gap-2.5 lg:gap-3">
            <h1 className="m-0 text-2xl font-bold tracking-tight lg:text-[28px]">Order #{current.number}</h1>
            <Badge tone={badge.tone}>{badge.label}</Badge>
          </div>
          <p className="m-0 text-sm leading-normal text-slate-600">
            Placed {formatDateTime(current.createdAt)}
            <span className="hidden lg:inline"> · </span>
            <br className="lg:hidden" />
            Payment: <strong className="text-slate-700">{paymentStatusText(current.paymentStatus)}</strong> · Order:{" "}
            <strong className="text-slate-700">{orderStatusText(current.orderStatus)}</strong>
          </p>
        </div>
        {(showPay || showOrderAgain || showRefund) && (
          <div className="flex flex-col gap-2.5 lg:flex-row">
            {showPay && (
              <Link to={`/orders/${current.id}/pay`} className={buttonClasses("primary", "", "lg")}>
                Pay now · <span className="tabular-nums">{formatCountdown(seconds)}</span>
              </Link>
            )}
            {showOrderAgain && (
              <Button variant="secondary" size="lg" onClick={() => orderAgain(current)}>
                Order again
              </Button>
            )}
            {showRefund && (
              <Button variant="dangerOutline" size="lg" onClick={openRefund}>
                Request refund
              </Button>
            )}
          </div>
        )}
      </div>

      {refundError && (
        <div role="alert" className="flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4">
          <AlertCircleIcon size={20} className="mt-px shrink-0 text-danger" />
          <p className="m-0 text-[15px] leading-normal text-red-900">
            <strong>{refundError}</strong> Nothing was changed.
          </p>
        </div>
      )}

      {current.paymentStatus === "REFUND_PENDING" && (
        <div role="status" className="flex gap-3 rounded-xl border border-blue-200 bg-blue-50 p-3.5 text-blue-900 lg:p-4">
          <Spinner className="mt-1" />
          <p className="m-0 text-[15px] leading-normal">
            {isRefundTakingLong(current.refundRequestedAt, current.serverTime)
              ? "This is taking longer than usual. You can leave this page – we'll email you when it's done."
              : "Your refund is being processed. This usually takes a few seconds."}
          </p>
        </div>
      )}

      {current.paymentStatus === "REFUNDED" && current.refundedAt && (
        <p role="status" className="m-0 flex items-center gap-3 rounded-xl border border-purple-200 bg-purple-50 px-3.5 py-3 text-[15px] text-purple-900">
          <RefundIcon size={18} className="shrink-0" />
          Refunded on {formatDate(current.refundedAt)} · {total} returned
        </p>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title={`Refund ${total} for order #${current.number}?`}
        confirmLabel="Request refund"
        busy={refund.isPending}
        busyLabel="Requesting refund…"
        onConfirm={confirmRefund}
        onClose={() => setConfirmOpen(false)}
      >
        <p className="m-0">The full amount will be returned.</p>
        {current.coupon && <p className="m-0">Coupon {current.coupon.code} will not be returned.</p>}
      </ConfirmDialog>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-6">
        <div className="flex min-w-0 flex-col gap-4 lg:flex-[999_1_560px]">
          <ItemsSection order={current} />
        </div>
        <div className="lg:flex-[1_1_320px]">
          <Timeline steps={buildTimeline(current)} />
        </div>
      </div>
    </div>
  );
}

function ItemsSection({ order }: { order: OrderDetails }) {
  const money = (minor: number) => formatMoney(minor, order.currency);

  return (
    <section
      aria-labelledby="items-heading"
      className="flex flex-col gap-3 rounded-[14px] border border-slate-200 bg-white p-4 lg:gap-2 lg:p-5"
    >
      <h2 id="items-heading" className="m-0 text-base font-semibold">
        Items
      </h2>

      <ul className="m-0 flex list-none flex-col gap-4 p-0 lg:hidden">
        {order.lines.map((line) => (
          <li key={line.productId} className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <ProductThumb name={line.name} category={line.category} size="sm" />
              <p className="m-0 text-[15px] font-semibold">{line.name}</p>
            </div>
            <dl className="m-0 grid grid-cols-3 gap-3">
              <Figure label="Qty" value={String(line.quantity)} />
              <Figure label="Unit price" value={money(line.unitPriceMinor)} />
              <Figure
                label="Discount"
                value={line.discountMinor > 0 ? `−${money(line.discountMinor)}` : "–"}
                accent={line.discountMinor > 0}
              />
              <Figure label="VAT" value={money(line.vatMinor)} />
              <Figure label="Total" value={money(line.totalMinor)} strong />
            </dl>
          </li>
        ))}
      </ul>

      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full min-w-140 border-collapse tabular-nums">
          <thead>
            <tr className="text-right text-xs font-semibold tracking-wide text-slate-600 uppercase">
              <th scope="col" className="border-b border-slate-200 px-3 py-2.5 text-left">Product</th>
              <th scope="col" className="border-b border-slate-200 px-3 py-2.5">Qty</th>
              <th scope="col" className="border-b border-slate-200 px-3 py-2.5">Unit price</th>
              <th scope="col" className="border-b border-slate-200 px-3 py-2.5">Discount</th>
              <th scope="col" className="border-b border-slate-200 px-3 py-2.5">VAT</th>
              <th scope="col" className="border-b border-slate-200 px-3 py-2.5">Total</th>
            </tr>
          </thead>
          <tbody className="text-right text-[15px]">
            {order.lines.map((line) => (
              <tr key={line.productId} className="border-b border-slate-100">
                <td className="px-3 py-3.5 text-left">
                  <span className="flex items-center gap-3">
                    <ProductThumb name={line.name} category={line.category} size="sm" />
                    {line.name}
                  </span>
                </td>
                <td className="px-3 py-3.5">{line.quantity}</td>
                <td className="px-3 py-3.5">{money(line.unitPriceMinor)}</td>
                <td className={`px-3 py-3.5 ${line.discountMinor > 0 ? "text-accent" : "text-slate-600"}`}>
                  {line.discountMinor > 0 ? `−${money(line.discountMinor)}` : "–"}
                </td>
                <td className="px-3 py-3.5">{money(line.vatMinor)}</td>
                <td className="px-3 py-3.5 font-bold">{money(line.totalMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col gap-4 border-t border-slate-100 pt-3 lg:mt-3 lg:flex-row lg:flex-wrap lg:justify-between lg:gap-6 lg:border-t-0 lg:pt-0">
        <dl className="m-0 grid grid-cols-[auto_1fr] content-start gap-x-4 gap-y-2 text-sm">
          <dt className="text-slate-600">Coupon</dt>
          <dd className="m-0 font-semibold text-indigo-800">
            {order.coupon ? `${order.coupon.code} · ${formatCouponScope(order.coupon)}` : "None"}
          </dd>
          <dt className="text-slate-600">Currency</dt>
          <dd className="m-0">{order.currency}</dd>
          <dt className="text-slate-600">Delivery country</dt>
          <dd className="m-0">{formatCountry(order.deliveryCountry)}</dd>
          <dt className="text-slate-600">VAT rate</dt>
          <dd className="m-0">{formatVatRate(order.vatRateBps)}</dd>
        </dl>
        <div className="lg:flex-[0_1_280px]">
          <PriceSummary
            totals={order.totals}
            currency={order.currency}
            vatRateBps={order.vatRateBps}
            heading={null}
            totalLabel={PAID_STATUSES.has(order.paymentStatus) ? "Total paid" : "Total"}
          />
        </div>
      </div>
    </section>
  );
}

function Figure({ label, value, strong = false, accent = false }: { label: string; value: string; strong?: boolean; accent?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-slate-600">{label}</dt>
      <dd
        className={`m-0 mt-0.5 text-[15px] tabular-nums ${strong ? "font-bold" : "font-semibold"} ${accent ? "text-accent" : ""}`}
      >
        {value}
      </dd>
    </div>
  );
}

function DetailsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the order" className="flex flex-col gap-4 lg:gap-6">
      <Skeleton className="block h-8 w-48 rounded-md" />
      <Skeleton className="block h-4 w-72 rounded-md" />
      <div className="flex flex-col gap-4 lg:flex-row lg:gap-6">
        <Skeleton className="block h-72 rounded-[14px] lg:flex-[999_1_560px]" />
        <Skeleton className="block h-72 rounded-[14px] lg:flex-[1_1_320px]" />
      </div>
    </div>
  );
}
