import { Link } from "react-router";
import type { OrderSummary } from "@fena/shared";
import { formatCountdown } from "../lib/time-left";
import { useTimeLeft } from "../lib/use-time-left";
import { buttonClasses } from "./Button";

interface OrderActionProps {
  order: OrderSummary;
  serverTime: string;
  receivedAt: number;
  fullWidth?: boolean;
}

export function OrderAction({ order, serverTime, receivedAt, fullWidth = false }: OrderActionProps) {
  const canPay = order.actions.includes("PAY");
  const seconds = useTimeLeft(canPay ? { expiresAt: order.expiresAt, serverTime, receivedAt } : null);

  if (canPay && seconds !== null && seconds > 0) {
    return (
      <Link
        to={`/orders/${order.id}/pay`}
        className={buttonClasses("primary", fullWidth ? "w-full" : "", fullWidth ? "lg" : "md")}
        aria-label={`Pay now for order #${order.number}, ${formatCountdown(seconds)} left`}
      >
        Pay now · <span className="tabular-nums">{formatCountdown(seconds)}</span>
      </Link>
    );
  }

  return (
    <Link
      to={`/orders/${order.id}`}
      className="inline-flex min-h-11 items-center px-2 text-sm font-semibold"
      aria-label={`View order #${order.number}`}
    >
      View
    </Link>
  );
}
