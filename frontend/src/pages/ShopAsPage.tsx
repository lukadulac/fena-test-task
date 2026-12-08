import { Navigate } from "react-router";
import { Logo } from "../components/Header";
import { useCustomerEmail } from "../lib/session";

export function ShopAsPage() {
  const email = useCustomerEmail();
  if (email) return <Navigate to="/products" replace />;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-14 max-w-[1100px] items-center px-4 lg:h-[68px] lg:px-6">
          <Logo />
        </div>
      </header>
      <main className="flex flex-1 flex-col items-center px-4 py-8 lg:px-6 lg:py-24">
        <h1 className="m-0 text-2xl font-bold">Who's shopping?</h1>
      </main>
    </div>
  );
}
