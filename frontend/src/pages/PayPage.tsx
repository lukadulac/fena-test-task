import { useParams } from "react-router";
import { useOrder } from "../api/orders";
import { PageTitle } from "../components/PageTitle";
import { ErrorState, Panel, Skeleton } from "../components/States";
import { formatMoney } from "../lib/format";

export function PayPage() {
  const { id = "" } = useParams();
  const order = useOrder(id);

  if (order.isPending) return <Skeleton className="block h-40 rounded-[14px]" />;
  if (order.isError) return <ErrorState error={order.error} onRetry={() => order.refetch()} />;

  return (
    <div className="flex flex-col gap-4">
      <PageTitle>Order #{order.data.number}</PageTitle>
      <Panel>
        <p className="m-0 text-[15px]">
          Pay <strong>{formatMoney(order.data.totals.totalMinor, order.data.currency)}</strong>
        </p>
      </Panel>
    </div>
  );
}
