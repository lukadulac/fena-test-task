import { Navigate, Outlet } from "react-router";
import { useCustomerEmail } from "../lib/session";
import { Header } from "./Header";

export function RequireCustomer() {
  const email = useCustomerEmail();
  if (!email) return <Navigate to="/" replace />;
  return <Outlet />;
}

export function ShopLayout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      <main className="mx-auto w-full max-w-275 flex-1 px-4 py-6 lg:px-6 lg:py-10">
        <Outlet />
      </main>
    </div>
  );
}
