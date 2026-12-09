import { useNavigate } from "react-router";
import type { OrderDetails } from "@fena/shared";
import { useToast } from "../components/Toast";
import { replaceWithOrder } from "./cart";
import { useCart } from "./cart-store";

export function useOrderAgain() {
  const [, updateCart] = useCart();
  const navigate = useNavigate();
  const toast = useToast();

  return (order: Pick<OrderDetails, "number" | "lines">) => {
    updateCart(() => replaceWithOrder(order.lines));
    toast({ message: `Cart replaced with items from order #${order.number}` });
    navigate("/cart");
  };
}
