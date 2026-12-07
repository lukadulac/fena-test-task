import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Country, Currency, PrismaClient, ProductCategory } from "./generated/prisma/client";

/**
 * Loads customers (with coupons) and products from seed-data/*.json.
 *
 * "Create if missing": existing rows are NOT overwritten. The migrate service
 * runs this on every `docker compose up`, and it must not reset stock, coupon
 * state or counters changed by real orders. For a clean start use `pnpm db:reset`.
 * Also used by integration tests after they empty the test database.
 */

interface SeedCoupon {
  code: string;
  expired: boolean;
  discountPercentage: number;
  category: ProductCategory | null;
}

interface SeedCustomer {
  id: string;
  name: string;
  email: string;
  deliveryCountry: Country;
  orderCurrency: Currency;
  completedOrdersCount: number;
  abandonedOrdersCount: number;
  discountCoupons: SeedCoupon[];
}

interface SeedProduct {
  id: string;
  name: string;
  shortDescription: string;
  inStock: number;
  allowSellingWhenOutOfStock: boolean;
  category: ProductCategory | null;
  priceList: { gbpMinor?: number; eurMinor?: number };
}

function readSeedFile<T>(name: string): T {
  return JSON.parse(readFileSync(resolve(import.meta.dirname, "../seed-data", name), "utf8")) as T;
}

export async function seedDatabase(prisma: PrismaClient): Promise<{ customers: number; products: number }> {
  const customers = readSeedFile<SeedCustomer[]>("customers.json");
  const products = readSeedFile<SeedProduct[]>("products.json");

  for (const { discountCoupons, ...customer } of customers) {
    await prisma.customer.upsert({
      where: { id: customer.id },
      update: {},
      create: customer,
    });

    for (const coupon of discountCoupons) {
      await prisma.coupon.upsert({
        where: { customerId_code: { customerId: customer.id, code: coupon.code } },
        update: {},
        create: { ...coupon, customerId: customer.id },
      });
    }
  }

  for (const { priceList, ...product } of products) {
    await prisma.product.upsert({
      where: { id: product.id },
      update: {},
      create: {
        ...product,
        priceGbpMinor: priceList.gbpMinor ?? null,
        priceEurMinor: priceList.eurMinor ?? null,
      },
    });
  }

  return { customers: customers.length, products: products.length };
}

