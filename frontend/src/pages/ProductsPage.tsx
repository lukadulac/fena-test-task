import type { CatalogProduct } from "@fena/shared";
import { useMe } from "../api/me";
import { useProducts } from "../api/products";
import { InfoIcon } from "../components/Icons";
import { ProductCard } from "../components/ProductCard";
import { ErrorState, Skeleton } from "../components/States";
import { useToast } from "../components/Toast";
import { addItem, quantityInCart, quantityLimit } from "../lib/cart";
import { useCart } from "../lib/cart-store";
import { formatCouponScope, formatVatRate } from "../lib/format";

export function ProductsPage() {
  const products = useProducts();
  const me = useMe();
  const [cart, updateCart] = useCart();
  const toast = useToast();

  function addToCart(product: CatalogProduct, quantity: number) {
    const limit = quantityLimit(product.stockLeft);
    const before = quantityInCart(cart, product.id);
    if (before >= limit) {
      toast({
        tone: "error",
        message: `Your cart already has the most you can order of ${product.name} (${limit}).`,
        action: { label: "View cart", to: "/cart" },
      });
      return;
    }
    updateCart((current) => addItem(current, product.id, quantity, limit));
    toast({ message: `${product.name} added to cart`, action: { label: "View cart", to: "/cart" } });
  }

  return (
    <div className="flex flex-col gap-4 lg:gap-6">
      <div className="flex flex-col gap-1 lg:gap-4">
        <h1 className="m-0 text-2xl font-bold tracking-tight lg:text-[28px]">Products</h1>
        {me.data && (
          <p className="m-0 text-[13px] text-slate-600 lg:hidden">
            {me.data.name} · {me.data.deliveryCountry} · {me.data.orderCurrency}
          </p>
        )}
      </div>

      {products.isPending && <CatalogSkeleton />}
      {products.isError && <ErrorState error={products.error} onRetry={() => products.refetch()} />}
      {products.data && (
        <>
          <div className="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between lg:gap-x-6 lg:gap-y-3 lg:px-4">
            <p className="m-0 flex items-center gap-2 text-sm text-slate-700">
              <InfoIcon size={16} />
              Prices include VAT ({formatVatRate(products.data.vatRateBps)})
            </p>
            {me.data && me.data.coupons.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="hidden text-[13px] text-slate-600 lg:inline">Your coupons:</span>
                {me.data.coupons.map((coupon) => (
                  <span
                    key={coupon.code}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-dashed border-indigo-300 bg-accent-tint px-3 text-[13px] font-medium text-indigo-800"
                  >
                    <b className="font-bold tracking-wide">{coupon.code}</b> · {formatCouponScope(coupon)}
                  </span>
                ))}
                <span className="w-full text-[13px] text-slate-600 lg:w-auto">Apply at checkout</span>
              </div>
            )}
          </div>

          <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 lg:grid-cols-3 lg:gap-5">
            {products.data.products.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                currency={products.data.currency}
                onAdd={addToCart}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function CatalogSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading products" className="flex flex-col gap-4 lg:gap-6">
      <Skeleton className="block h-12 rounded-xl" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-5">
        {[0, 1, 2, 3, 4, 5].map((index) => (
          <div key={index} className="overflow-hidden rounded-[14px] border border-slate-200 bg-white">
            <Skeleton className="block h-24 lg:h-30" />
            <div className="flex flex-col gap-3 p-4">
              <Skeleton className="block h-4 w-2/3 rounded-md" />
              <Skeleton className="block h-3.5 w-full rounded-md" />
              <Skeleton className="block h-6 w-1/3 rounded-md" />
              <Skeleton className="block h-11 w-full rounded-[10px]" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
