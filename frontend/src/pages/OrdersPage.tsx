import { Link } from "react-router";
import { useOrders } from "../api/orders";
import { Badge } from "../components/Badge";
import { buttonClasses } from "../components/Button";
import { ListIcon } from "../components/Icons";
import { OrderAction } from "../components/OrderAction";
import { EmptyState, ErrorState, Skeleton } from "../components/States";
import { formatDateTime, formatMoney } from "../lib/format";
import { paymentStatusBadge } from "../lib/status";

function itemsLabel(count: number): string {
  return count === 1 ? "1 item" : `${count} items`;
}

export function OrdersPage() {
  const orders = useOrders();

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-bold tracking-tight lg:text-[28px]">My orders</h1>
        <p className="m-0 text-sm text-slate-600">Your 50 most recent orders, newest first.</p>
      </div>

      {orders.isPending && <OrdersSkeleton />}
      {orders.isError && <ErrorState error={orders.error} onRetry={() => orders.refetch()} />}
      {orders.data && orders.data.orders.length === 0 && (
        <EmptyState
          icon={<ListIcon size={28} />}
          title="No orders yet"
          message="Your orders will show up here."
          action={
            <Link to="/products" className={buttonClasses("primary")}>
              Start shopping
            </Link>
          }
        />
      )}
      {orders.data && orders.data.orders.length > 0 && (
        <>
          <ul className="m-0 flex list-none flex-col gap-3 p-0 lg:hidden">
            {orders.data.orders.map((order) => {
              const badge = paymentStatusBadge(order.paymentStatus);
              return (
                <li key={order.id} className="flex flex-col gap-1.5 rounded-[14px] border border-slate-200 bg-white p-4">
                  <div className="flex items-center justify-between gap-3">
                    <Link
                      to={`/orders/${order.id}`}
                      className="inline-flex min-h-8 items-center text-[17px] font-bold no-underline"
                    >
                      Order #{order.number}
                    </Link>
                    <Badge tone={badge.tone}>{badge.label}</Badge>
                  </div>
                  <p className="m-0 text-sm text-slate-600">{formatDateTime(order.createdAt)}</p>
                  <p className="m-0 flex justify-between text-[15px]">
                    <span className="text-slate-700">{itemsLabel(order.itemCount)}</span>
                    <strong className="tabular-nums">{formatMoney(order.totalMinor, order.currency)}</strong>
                  </p>
                  <div className="mt-2 flex justify-end">
                    <OrderAction
                      order={order}
                      serverTime={orders.data.serverTime}
                      receivedAt={orders.dataUpdatedAt}
                      fullWidth
                    />
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="hidden overflow-x-auto rounded-[14px] border border-slate-200 bg-white lg:block">
            <table className="w-full min-w-190 border-collapse">
              <thead>
                <tr className="bg-slate-50 text-left text-xs font-semibold tracking-wide text-slate-600 uppercase">
                  <th scope="col" className="border-b border-slate-200 px-4 py-3">Order</th>
                  <th scope="col" className="border-b border-slate-200 px-4 py-3">Date</th>
                  <th scope="col" className="border-b border-slate-200 px-4 py-3">Items</th>
                  <th scope="col" className="border-b border-slate-200 px-4 py-3 text-right">Total</th>
                  <th scope="col" className="border-b border-slate-200 px-4 py-3">Status</th>
                  <th scope="col" className="border-b border-slate-200 px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {orders.data.orders.map((order) => {
                  const badge = paymentStatusBadge(order.paymentStatus);
                  return (
                    <tr key={order.id} className="h-16 border-b border-slate-100 text-[15px] last:border-b-0">
                      <td className="px-4 py-2.5">
                        <Link to={`/orders/${order.id}`} className="font-bold no-underline">
                          #{order.number}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 text-slate-700 tabular-nums">{formatDateTime(order.createdAt)}</td>
                      <td className="px-4 py-2.5 text-slate-700">{itemsLabel(order.itemCount)}</td>
                      <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                        {formatMoney(order.totalMinor, order.currency)}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={badge.tone}>{badge.label}</Badge>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <OrderAction order={order} serverTime={orders.data.serverTime} receivedAt={orders.dataUpdatedAt} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function OrdersSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading your orders" className="flex flex-col gap-3">
      {[0, 1, 2, 3].map((index) => (
        <Skeleton key={index} className="block h-32 rounded-[14px] lg:h-16" />
      ))}
    </div>
  );
}
