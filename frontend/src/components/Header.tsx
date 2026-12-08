import { Link, NavLink } from "react-router";
import { buttonClasses } from "./Button";
import { CartIcon } from "./Icons";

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
      <div className="mx-auto flex h-14 max-w-275 items-center justify-between gap-4 px-4 lg:h-17 lg:px-6">
        <Logo />
        <nav aria-label="Main" className="flex items-center gap-1 lg:gap-2">
          <div className="hidden lg:block">
            <NavLink to="/orders" className={buttonClasses("ghost")}>
              My orders
            </NavLink>
          </div>
          <NavLink
            to="/cart"
            aria-label="Cart"
            className="inline-flex size-11 items-center justify-center gap-2 rounded-[10px] text-slate-900 no-underline hover:bg-slate-100 hover:text-slate-900 lg:h-11 lg:w-auto lg:border lg:border-slate-300 lg:bg-white lg:px-4.5 lg:text-[15px] lg:font-semibold lg:hover:bg-slate-50"
          >
            <CartIcon size={22} />
            <span className="hidden lg:inline">Cart</span>
          </NavLink>
        </nav>
      </div>
    </header>
  );
}
