import type { ProductCategory } from "@fena/shared";

const tileLooks: Record<ProductCategory | "none", string> = {
  furniture: "bg-[#F3EEE6] text-[#6B4F2A]",
  electronics: "bg-[#E8EEFB] text-[#2F3F8F]",
  none: "bg-[#E9F3EC] text-[#2F5D3A]",
};

export function tileLook(category: ProductCategory | null): string {
  return tileLooks[category ?? "none"];
}

export function monogram(name: string): string {
  return name
    .split(/\s+/)
    .filter((word) => /[a-z]/i.test(word))
    .slice(0, 2)
    .map((word) => word.replace(/[^a-z0-9]/gi, "").charAt(0).toUpperCase())
    .join("");
}

const thumbSizes = {
  md: "size-14 rounded-[10px] text-lg lg:size-16 lg:text-xl",
  sm: "size-11 rounded-lg text-[15px]",
};

export function ProductThumb({
  name,
  category,
  size = "md",
}: {
  name: string;
  category: ProductCategory | null;
  size?: keyof typeof thumbSizes;
}) {
  return (
    <div
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center font-bold ${thumbSizes[size]} ${tileLook(category)}`}
    >
      {monogram(name)}
    </div>
  );
}
