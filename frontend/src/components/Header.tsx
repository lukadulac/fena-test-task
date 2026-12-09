import { useEffect, useRef } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { useChangeCustomer, useMe } from "../api/me";
import { lineCount } from "../lib/cart";
import { useCart } from "../lib/cart-store";
import { buttonClasses } from "./Button";
import { CartIcon, MenuIcon } from "./Icons";
import { Skeleton } from "./States";

export function Logo() {
  return (
    <Link
      to="/products"
      className="flex items-center gap-2 text-[17px] font-bold text-slate-900 no-underline hover:text-slate-900 lg:gap-2.5 lg:text-[19px]"
    >
      <span className="inline-flex size-7 items-center justify-center rounded-lg bg-accent text-sm text-white lg:size-7.5 lg:text-[15px]">
        F
      </span>
      Fena Shop
    </Link>
  );
}

export function Header() {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex h-14 max-w-275 items-center justify-between gap-4 pr-2 pl-4 lg:h-17 lg:pr-6 lg:pl-6">
        <Logo />
        <nav aria-label="Main" className="flex items-center gap-0.5 lg:gap-4">
          <div className="hidden lg:block">
            <ShoppingAs />
          </div>
          <div className="hidden lg:block">
            <NavLink to="/orders" className={buttonClasses("ghost")}>
              My orders
            </NavLink>
          </div>
          <CartLink />
          <div className="lg:hidden">
            <MobileMenu />
          </div>
        </nav>
      </div>
    </header>
  );
}

function CartLink() {
  const [cart] = useCart();
  const count = lineCount(cart);
  const label = count === 1 ? "Cart, 1 product" : `Cart, ${count} products`;

  return (
    <NavLink
      to="/cart"
      aria-label={label}
      className="relative inline-flex size-11 items-center justify-center gap-2 rounded-[10px] text-slate-900 no-underline hover:bg-slate-100 hover:text-slate-900 lg:h-11 lg:w-auto lg:border lg:border-slate-300 lg:bg-white lg:px-4.5 lg:text-[15px] lg:font-semibold lg:hover:bg-slate-50"
    >
      <CartIcon size={22} />
      <span className="hidden lg:inline">Cart</span>
      {count > 0 && (
        <span className="absolute top-1 right-0.5 inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-bold text-white lg:static lg:h-5.5 lg:min-w-5.5 lg:text-xs">
          {count}
        </span>
      )}
    </NavLink>
  );
}

function CustomerLine() {
  const me = useMe();
  if (!me.data) return <Skeleton className="inline-block h-4 w-48 rounded-md align-middle" />;
  return (
    <>
      <strong className="font-semibold text-slate-900">{me.data.name}</strong> · {me.data.deliveryCountry} ·{" "}
      {me.data.orderCurrency}
    </>
  );
}

function ShoppingAs() {
  const changeCustomer = useChangeCustomer();
  return (
    <p className="m-0 text-sm text-slate-600">
      Shopping as <CustomerLine /> ·{" "}
      <button
        type="button"
        onClick={changeCustomer}
        className="cursor-pointer border-0 bg-transparent p-0 text-sm text-accent underline underline-offset-2 hover:text-accent-hover"
      >
        Not you? Change
      </button>
    </p>
  );
}

function MobileMenu() {
  const changeCustomer = useChangeCustomer();
  const menuRef = useRef<HTMLDetailsElement>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    menuRef.current?.removeAttribute("open");
  }, [pathname]);

  const itemLook =
    "flex min-h-11 w-full cursor-pointer items-center rounded-lg border-0 bg-transparent px-3 text-left text-[15px] font-medium text-slate-900 no-underline hover:bg-slate-100 hover:text-slate-900";

  return (
    <details ref={menuRef} className="relative">
      <summary
        aria-label="Menu"
        className="flex size-11 cursor-pointer list-none items-center justify-center rounded-[10px] text-slate-900 hover:bg-slate-100 [&::-webkit-details-marker]:hidden"
      >
        <MenuIcon size={22} />
      </summary>
      <div className="absolute top-full right-0 z-40 mt-2 flex w-64 flex-col gap-1 rounded-xl border border-slate-200 bg-white p-2 shadow-[0_10px_30px_rgba(15,23,42,0.12)]">
        <p className="m-0 px-3 py-2 text-[13px] text-slate-600">
          Shopping as <CustomerLine />
        </p>
        <Link to="/orders" className={itemLook}>
          My orders
        </Link>
        <button type="button" onClick={changeCustomer} className={itemLook}>
          Change customer
        </button>
      </div>
    </details>
  );
}
