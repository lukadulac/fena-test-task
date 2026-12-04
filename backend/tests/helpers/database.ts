import { seedDatabase } from "@fena/database";
import { prisma } from "../../src/db";

/**
 * Empties every table and loads the seed data again, so each test file starts
 * from the same known state. Only ever runs against the test database.
 */
export async function resetDatabase() {
  if (!process.env.DATABASE_URL?.includes("fena_test")) {
    throw new Error("Refusing to reset a database that is not the test database");
  }
  await prisma.$executeRawUnsafe(
    `TRUNCATE "Notification", "OutboxEvent", "PaymentAttempt", "OrderItem", "Coupon", "Order", "Product", "Customer" RESTART IDENTITY CASCADE`,
  );
  await seedDatabase(prisma);
}

/** Snapshot of everything a read-only endpoint must not change. */
export async function snapshotMutableState() {
  const [products, coupons, orders] = await Promise.all([
    prisma.product.findMany({ select: { id: true, inStock: true }, orderBy: { id: "asc" } }),
    prisma.coupon.findMany({
      select: { customerId: true, code: true, expired: true, reservedByOrderId: true },
      orderBy: [{ customerId: "asc" }, { code: "asc" }],
    }),
    prisma.order.count(),
  ]);
  return { products, coupons, orders };
}

/**
 * Puts a customer's coupon on hold by a PENDING order, the way order creation
 * will. Used to test that a reserved coupon cannot be quoted again.
 */
export async function reserveCouponWithPendingOrder(customerId: string, code: string) {
  const customer = await prisma.customer.findUniqueOrThrow({ where: { id: customerId } });
  const order = await prisma.order.create({
    data: {
      customerId,
      currency: customer.orderCurrency,
      deliveryCountry: customer.deliveryCountry,
      vatRateBps: 2000,
      netMinor: 0,
      discountMinor: 0,
      vatMinor: 0,
      totalMinor: 0,
      expiresAt: new Date(Date.now() + 10 * 60_000),
    },
  });
  await prisma.coupon.update({
    where: { customerId_code: { customerId, code } },
    data: { reservedByOrderId: order.id },
  });
}
