import { Navigate, Route, Routes } from "react-router";
import { RequireCustomer, ShopLayout } from "./components/Layout";
import { CartPage } from "./pages/CartPage";
import { OrderDetailsPage } from "./pages/OrderDetailsPage";
import { OrdersPage } from "./pages/OrdersPage";
import { PayPage } from "./pages/PayPage";
import { ProductsPage } from "./pages/ProductsPage";
import { ShopAsPage } from "./pages/ShopAsPage";

export function App() {
  return (
    <Routes>
      <Route path="/" element={<ShopAsPage />} />
      <Route element={<RequireCustomer />}>
        <Route element={<ShopLayout />}>
          <Route path="/products" element={<ProductsPage />} />
          <Route path="/cart" element={<CartPage />} />
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="/orders/:id" element={<OrderDetailsPage />} />
          <Route path="/orders/:id/pay" element={<PayPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
