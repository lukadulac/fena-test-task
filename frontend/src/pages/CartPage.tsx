import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { useMe } from "../api/me";
import { useProducts } from "../api/products";
import { useQuote } from "../api/quote";
import { Button, buttonClasses } from "../components/Button";
import { CartLine } from "../components/CartLine";
import { CouponPanel, type CouponError } from "../components/CouponPanel";
import { CartIcon } from "../components/Icons";
import { PriceSummary } from "../components/PriceSummary";
import { BUSY_MESSAGE, EmptyState, ErrorState, Skeleton } from "../components/States";
import { useToast } from "../components/Toast";
import { isApiError, isTryAgain } from "../lib/api";
import {
  applyCoupon,
  quantityLimit,
  removeCoupon,
  removeItem,
  setQuantity,
  toQuoteRequest,
  unknownProductIds,
} from "../lib/cart";
import { useCart } from "../lib/cart-store";
import { formatMoney } from "../lib/format";

export function CartPage() {
  const [cart, updateCart] = useCart();
  const products = useProducts();
  const me = useMe();
  const toast = useToast();
  const [couponError, setCouponError] = useState<CouponError | null>(null);

  const catalog = useMemo(
    () => new Map((products.data?.products ?? []).map((product) => [product.id, product])),
    [products.data],
  );
  const missingIds = products.data ? unknownProductIds(cart, new Set(catalog.keys())) : [];
  const quoteRequest = products.data && missingIds.length === 0 ? toQuoteRequest(cart) : null;
  const quote = useQuote(quoteRequest);

  useEffect(() => {
    if (missingIds.length === 0) return;
    updateCart((current) => missingIds.reduce(removeItem, current));
    toast({
      tone: "error",
      message:
        missingIds.length === 1
          ? "A product in your cart is no longer sold and was removed."
          : `${missingIds.length} products in your cart are no longer sold and were removed.`,
    });
  }, [missingIds.join(","), updateCart, toast]);

  const quoteError = quote.isError && !quote.isUpdating ? quote.error : null;
  const isCouponProblem = isApiError(quoteError) && quoteError.code.startsWith("COUPON_");

  useEffect(() => {
    if (!isCouponProblem || !cart.couponCode || !quoteError) return;
    setCouponError({ code: cart.couponCode, message: quoteError.message });
    updateCart(removeCoupon);
  }, [isCouponProblem, quoteError, cart.couponCode, updateCart]);

  useEffect(() => {
    if (isApiError(quoteError, "PRODUCT_NOT_FOUND")) void products.refetch();
  }, [quoteError, products]);

  if (cart.items.length === 0) {
    return (
      <div className="flex flex-col gap-4 lg:gap-6">
        <CartTitle />
        <EmptyState
          icon={<CartIcon size={28} strokeWidth={1.8} />}
          title="Your cart is empty"
          message="Add a few products and come back to place your order."
          action={
            <Link to="/products" className={buttonClasses("primary")}>
              Browse products
            </Link>
          }
        />
      </div>
    );
  }

  if (products.isPending) return <CartSkeleton />;
  if (products.isError) return <ErrorState error={products.error} onRetry={() => products.refetch()} />;

  const data = quote.data;
  const updating = quote.isUpdating;
  const lineProblem = isCouponProblem ? null : quoteError;
  const canPlaceOrder = data !== undefined && !updating && quoteError === null;
  const appliedCoupon = !cart.couponCode
    ? null
    : data?.coupon?.code === cart.couponCode
      ? data.coupon
      : (me.data?.coupons.find((coupon) => coupon.code === cart.couponCode) ?? null);
  const totalText = canPlaceOrder ? formatMoney(data.totals.totalMinor, data.currency) : null;

  return (
    <div className="flex flex-col gap-4 lg:gap-6">
      <CartTitle />
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-6">
        <section aria-label="Order lines" className="flex min-w-0 flex-col gap-4 lg:flex-[999_1_560px]">
          {cart.items.map((item) => {
            const product = catalog.get(item.productId);
            if (!product) return null;
            return (
              <CartLine
                key={item.productId}
                name={product.name}
                category={product.category}
                quantity={item.quantity}
                limit={quantityLimit(product.stockLeft)}
                line={data?.lines.find((line) => line.productId === item.productId)}
                currency={data?.currency}
                vatRateBps={data?.vatRateBps}
                coupon={data?.coupon ?? null}
                updating={updating}
                onQuantityChange={(quantity) =>
                  updateCart((current) => setQuantity(current, item.productId, quantity, quantityLimit(product.stockLeft)))
                }
                onRemove={() => updateCart((current) => removeItem(current, item.productId))}
              />
            );
          })}
        </section>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-6 lg:flex-[1_1_340px]">
          <CouponPanel
            applied={appliedCoupon}
            pendingCode={appliedCoupon || !updating ? null : cart.couponCode}
            error={couponError}
            available={me.data?.coupons ?? []}
            onApply={(code) => {
              setCouponError(null);
              updateCart((current) => applyCoupon(current, code));
            }}
            onRemove={() => updateCart(removeCoupon)}
            onEdit={() => setCouponError(null)}
          />
          <section className="flex flex-col gap-3 rounded-[14px] border border-slate-200 bg-white p-4 lg:gap-3.5 lg:p-5">
            <PriceSummary
              totals={lineProblem ? undefined : data?.totals}
              currency={data?.currency}
              vatRateBps={data?.vatRateBps ?? products.data.vatRateBps}
              updating={updating}
            />
            {lineProblem && (
              <div role="alert" className="flex flex-col items-start gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
                <p className="m-0">{isTryAgain(lineProblem) ? BUSY_MESSAGE : lineProblem.message}</p>
                {isTryAgain(lineProblem) && (
                  <Button variant="secondary" onClick={() => quote.refetch()}>
                    Try again
                  </Button>
                )}
              </div>
            )}
            <div className="hidden lg:block">
              <Button className="min-h-12 w-full text-base" disabled={!canPlaceOrder}>
                Place order
              </Button>
            </div>
            <p className="m-0 text-[13px] leading-normal text-slate-600">
              You'll have 10 minutes to pay. Items and coupon are held for you during that time.
            </p>
          </section>
        </aside>
      </div>

      <div aria-hidden="true" className="h-20 lg:hidden" />
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-slate-200 bg-white px-4 pt-3 pb-5 shadow-[0_-6px_20px_rgba(15,23,42,0.06)] lg:hidden">
        <div className="flex flex-col">
          <span className="text-xs text-slate-600">Total</span>
          {totalText === null ? (
            <Skeleton className="mt-1 inline-block h-5 w-24 rounded-md" />
          ) : (
            <span className="text-xl font-bold tabular-nums">{totalText}</span>
          )}
        </div>
        <Button className="min-h-12 flex-1 text-base" disabled={!canPlaceOrder}>
          Place order
        </Button>
      </div>
    </div>
  );
}

function CartTitle() {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-4">
      <h1 className="m-0 text-2xl font-bold tracking-tight lg:text-[28px]">Review your order</h1>
      <Link to="/products" className="text-[15px] font-semibold">
        ← Continue shopping
      </Link>
    </div>
  );
}

function CartSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading your cart" className="flex flex-col gap-4 lg:gap-6">
      <CartTitle />
      <div className="flex flex-col gap-4 lg:flex-row lg:gap-6">
        <div className="flex flex-col gap-4 lg:flex-[999_1_560px]">
          {[0, 1].map((index) => (
            <Skeleton key={index} className="block h-40 rounded-[14px]" />
          ))}
        </div>
        <Skeleton className="block h-72 rounded-[14px] lg:flex-[1_1_340px]" />
      </div>
    </div>
  );
}
