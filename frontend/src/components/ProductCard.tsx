import { useState } from "react";
import type { CatalogProduct, Currency, ProductCategory } from "@fena/shared";
import { availabilityBadge, isOrderable } from "../lib/availability";
import { quantityLimit } from "../lib/cart";
import { formatCategory, formatMoney } from "../lib/format";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { BagIcon, ElectronicsIcon, FurnitureIcon } from "./Icons";
import { QuantityStepper } from "./QuantityStepper";

const tileLooks: Record<ProductCategory | "none", string> = {
  furniture: "bg-[#F3EEE6] text-[#6B4F2A]",
  electronics: "bg-[#E8EEFB] text-[#2F3F8F]",
  none: "bg-[#E9F3EC] text-[#2F5D3A]",
};

function monogram(name: string): string {
  return name
    .split(/\s+/)
    .filter((word) => /[a-z]/i.test(word))
    .slice(0, 2)
    .map((word) => word.replace(/[^a-z0-9]/gi, "").charAt(0).toUpperCase())
    .join("");
}

function CategoryIcon({ category }: { category: ProductCategory | null }) {
  if (category === "furniture") return <FurnitureIcon size={32} strokeWidth={1.7} />;
  if (category === "electronics") return <ElectronicsIcon size={32} strokeWidth={1.7} />;
  return <BagIcon size={32} strokeWidth={1.7} />;
}

interface ProductCardProps {
  product: CatalogProduct;
  currency: Currency;
  onAdd: (product: CatalogProduct, quantity: number) => void;
}

export function ProductCard({ product, currency, onAdd }: ProductCardProps) {
  const [quantity, setQuantity] = useState(1);
  const orderable = isOrderable(product.availability);
  const limit = quantityLimit(product.stockLeft);
  const badge = availabilityBadge(product);

  function add() {
    onAdd(product, quantity);
    setQuantity(1);
  }

  return (
    <li className="flex flex-col overflow-hidden rounded-[14px] border border-slate-200 bg-white">
      <div
        className={`flex h-24 items-center justify-between px-5 lg:h-30 ${tileLooks[product.category ?? "none"]}`}
      >
        <span aria-hidden="true" className="text-[30px] font-bold tracking-wide lg:text-[34px]">
          {monogram(product.name)}
        </span>
        <span className="flex flex-col items-center gap-1.5 text-xs font-semibold">
          <CategoryIcon category={product.category} />
          {formatCategory(product.category)}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-2.5 p-4">
        <div className="flex flex-col gap-1">
          <h2 className="m-0 text-base leading-snug font-semibold">{product.name}</h2>
          <p className="m-0 text-sm leading-normal text-slate-600">{product.shortDescription}</p>
        </div>
        {product.unitPriceInclVatMinor !== null && (
          <p className="m-0 flex items-baseline gap-1.5">
            <span
              className={`text-xl font-bold tabular-nums ${orderable ? "text-slate-900" : "text-slate-500"}`}
            >
              {formatMoney(product.unitPriceInclVatMinor, currency)}
            </span>
            <span className="text-xs text-slate-600">incl. VAT</span>
          </p>
        )}
        <div>
          <Badge tone={badge.tone}>{badge.label}</Badge>
        </div>
        <div className="mt-auto flex items-center gap-2.5 pt-1.5">
          <QuantityStepper
            value={orderable ? quantity : 1}
            max={limit}
            onChange={setQuantity}
            disabled={!orderable}
            label={`Quantity of ${product.name}`}
          />
          <Button className="flex-1" disabled={!orderable} onClick={add}>
            Add to cart
          </Button>
        </div>
      </div>
    </li>
  );
}
