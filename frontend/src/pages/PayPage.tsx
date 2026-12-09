import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import type { OrderDetails } from "@fena/shared";
import { useOrder, usePay } from "../api/orders";
import { Badge } from "../components/Badge";
import { Button, buttonClasses } from "../components/Button";
import { Countdown } from "../components/Countdown";
import { CheckIcon, CloseIcon, InfoIcon, TimerIcon } from "../components/Icons";
import { OrderSummaryCard } from "../components/OrderSummaryCard";
import { PaymentHistory } from "../components/PaymentHistory";
import { ResultPanel } from "../components/ResultPanel";
import { BUSY_MESSAGE, EmptyState, ErrorState, Skeleton } from "../components/States";
import { useToast } from "../components/Toast";
import { isApiError, isTryAgain } from "../lib/api";
import { formatMoney, formatTime } from "../lib/format";
import { paymentStatusBadge } from "../lib/status";
import { useOrderAgain } from "../lib/use-order-again";
import { useTimeLeft } from "../lib/use-time-left";

const PAID_STATUSES = new Set(["PAID", "REFUND_PENDING", "REFUNDED"]);

export function PayPage() {
  const { id = "" } = useParams();
  const order = useOrder(id);
  const pay = usePay(id);
  const toast = useToast();
  const orderAgain = useOrderAgain();
  const [justPaid, setJustPaid] = useState(false);

  const data = order.data;
  const seconds = useTimeLeft(
    data ? { expiresAt: data.expiresAt, serverTime: data.serverTime, receivedAt: order.dataUpdatedAt } : null,
  );
  const timeIsUp = data?.paymentStatus === "PENDING" && seconds === 0;
  const refetchOrder = order.refetch;

  useEffect(() => {
    if (timeIsUp) void refetchOrder();
  }, [timeIsUp, refetchOrder]);

  if (order.isPending) return <PaySkeleton />;
  if (isApiError(order.error, "ORDER_NOT_FOUND")) return <OrderNotFound />;
  if (order.isError) return <ErrorState error={order.error} onRetry={() => order.refetch()} />;

  const current = order.data;
  const badge = paymentStatusBadge(current.paymentStatus);
  const isPaid = PAID_STATUSES.has(current.paymentStatus);
  const view =
    justPaid && isPaid
      ? "success"
      : isPaid || isApiError(pay.error, "ORDER_NOT_PAYABLE")
        ? "already-paid"
        : current.paymentStatus === "EXPIRED" || timeIsUp || isApiError(pay.error, "ORDER_EXPIRED")
          ? "expired"
          : "pay";

  function simulate(outcome: "SUCCESS" | "FAILURE") {
    pay.mutate(outcome, {
      onSuccess: (updated) => {
        if (updated.paymentStatus === "PAID") setJustPaid(true);
      },
      onError: (error) => {
        if (isApiError(error, "ORDER_EXPIRED") || isApiError(error, "ORDER_NOT_PAYABLE")) return;
        toast({ tone: "error", message: isTryAgain(error) ? BUSY_MESSAGE : error.message });
      },
    });
  }

  return (
    <div className="flex flex-col gap-4 lg:gap-6">
      <div className="flex flex-col gap-2 lg:gap-2.5">
        <Link to="/orders" className="inline-flex min-h-8 items-center self-start text-sm font-semibold">
          ← My orders
        </Link>
        <div className="flex flex-wrap items-center gap-2.5 lg:gap-3">
          <h1 className="m-0 text-2xl font-bold tracking-tight lg:text-[28px]">Order #{current.number}</h1>
          <Badge tone={badge.tone}>{badge.label}</Badge>
        </div>
      </div>

      {view === "pay" && seconds !== null && (
        <Countdown
          seconds={seconds}
          totalSeconds={Math.round((Date.parse(current.expiresAt) - Date.parse(current.createdAt)) / 1000)}
          expiresAt={current.expiresAt}
        />
      )}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-6">
        <div className="flex min-w-0 flex-col lg:flex-[999_1_560px]">
          {view === "pay" && <PayPanel order={current} pay={pay} onSimulate={simulate} />}
          {view === "success" && (
            <div className="flex flex-col gap-4">
              <SuccessPanel order={current} />
              <section className="rounded-[14px] border border-slate-200 bg-white p-4 lg:p-6">
                <PaymentHistory attempts={current.paymentAttempts} currency={current.currency} separated={false} />
              </section>
            </div>
          )}
          {view === "already-paid" && (
            <ResultPanel
              tone="info"
              icon={<InfoIcon size={30} />}
              title={`Order #${current.number} has already been paid`}
              actions={
                <Link to={`/orders/${current.id}`} className={buttonClasses("primary", "", "lg")}>
                  View order
                </Link>
              }
            >
              <p className="m-0 text-[15px] leading-normal text-slate-600">
                No need to pay again – nothing more will be charged.
              </p>
            </ResultPanel>
          )}
          {view === "expired" && (
            <ResultPanel
              tone="neutral"
              icon={<TimerIcon size={30} />}
              title="Payment window closed"
              actions={
                <>
                  <Button size="lg" onClick={() => orderAgain(current)}>
                    Order again
                  </Button>
                  <Link to="/products" className={buttonClasses("secondary", "", "lg")}>
                    Back to shop
                  </Link>
                </>
              }
            >
              <p className="m-0 text-[15px] leading-normal text-slate-600">
                The payment window for order #{current.number} has closed. Items and coupon will be released.
              </p>
            </ResultPanel>
          )}
        </div>
        <div className="lg:flex-[1_1_320px]">
          <OrderSummaryCard order={current} />
        </div>
      </div>
    </div>
  );
}

function PayPanel({
  order,
  pay,
  onSimulate,
}: {
  order: OrderDetails;
  pay: ReturnType<typeof usePay>;
  onSimulate: (outcome: "SUCCESS" | "FAILURE") => void;
}) {
  const latest = order.paymentAttempts.at(-1);
  const amount = formatMoney(order.totals.totalMinor, order.currency);

  return (
    <section
      aria-labelledby="pay-heading"
      aria-busy={pay.isPending || undefined}
      className="flex flex-col gap-3.5 rounded-[14px] border border-slate-200 bg-white p-4 lg:gap-4.5 lg:p-6"
    >
      <h2 id="pay-heading" className="m-0 text-[17px] font-bold lg:text-lg">
        Pay {amount}
      </h2>
      <p className="m-0 flex items-center gap-2.5 rounded-[10px] bg-slate-100 px-3 py-2.5 text-sm text-slate-700 lg:px-3.5 lg:py-3">
        <InfoIcon size={18} className="shrink-0" />
        This is a simulation – no real payment is taken.
      </p>
      {latest?.status === "FAILED" && (
        <div role="alert" className="flex gap-3 rounded-[10px] border border-red-200 bg-red-50 px-4 py-3.5">
          <CloseIcon size={20} className="mt-px shrink-0 text-danger" />
          <p className="m-0 text-[15px] leading-normal text-red-900">
            <strong>Payment failed: {latest.failureReason ?? "the payment was declined"}.</strong> You can try again
            until the timer runs out.
          </p>
        </div>
      )}
      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap">
        <Button
          size="lg"
          className="lg:flex-[1_1_240px]"
          disabled={pay.isPending}
          loading={pay.isPending && pay.variables === "SUCCESS"}
          loadingText="Processing payment…"
          onClick={() => onSimulate("SUCCESS")}
        >
          Simulate successful payment
        </Button>
        <Button
          variant="secondary"
          size="lg"
          className="lg:flex-[1_1_200px]"
          disabled={pay.isPending}
          loading={pay.isPending && pay.variables === "FAILURE"}
          loadingText="Processing payment…"
          onClick={() => onSimulate("FAILURE")}
        >
          Simulate failed payment
        </Button>
      </div>
      <PaymentHistory attempts={order.paymentAttempts} currency={order.currency} />
    </section>
  );
}

function SuccessPanel({ order }: { order: OrderDetails }) {
  const paid = order.paymentAttempts.find((attempt) => attempt.status === "SUCCEEDED");
  return (
    <ResultPanel
      tone="success"
      icon={<CheckIcon size={32} strokeWidth={2.4} />}
      title={`Payment confirmed – order #${order.number}`}
      actions={
        <>
          <Link to={`/orders/${order.id}`} className={buttonClasses("primary", "", "lg")}>
            View order
          </Link>
          <Link to="/products" className={buttonClasses("secondary", "", "lg")}>
            Continue shopping
          </Link>
        </>
      }
    >
      <p className="m-0 text-[15px] leading-normal text-slate-600">
        Your order details and invoice will be sent to your email.
      </p>
      {paid && (
        <p className="m-0 text-sm text-slate-700">
          Paid <strong className="tabular-nums">{formatMoney(paid.amountMinor, order.currency)}</strong> ·{" "}
          {formatTime(paid.createdAt)}
        </p>
      )}
    </ResultPanel>
  );
}

function OrderNotFound() {
  return (
    <EmptyState
      icon={<InfoIcon size={28} />}
      title="Order not found"
      message="It may belong to another customer."
      action={
        <Link to="/orders" className={buttonClasses("primary")}>
          Back to my orders
        </Link>
      }
    />
  );
}

function PaySkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the order" className="flex flex-col gap-4 lg:gap-6">
      <Skeleton className="block h-8 w-48 rounded-md" />
      <Skeleton className="block h-24 rounded-[14px]" />
      <div className="flex flex-col gap-4 lg:flex-row lg:gap-6">
        <Skeleton className="block h-64 rounded-[14px] lg:flex-[999_1_560px]" />
        <Skeleton className="block h-64 rounded-[14px] lg:flex-[1_1_320px]" />
      </div>
    </div>
  );
}
