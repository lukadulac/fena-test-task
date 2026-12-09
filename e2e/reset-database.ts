import { createPrismaClient, seedDatabase } from "@fena/database";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl?.includes("fena_test")) {
  throw new Error("Refusing to reset a database that is not the test database (fena_test)");
}

const prisma = createPrismaClient(databaseUrl);
try {
  await prisma.$executeRawUnsafe(
    `TRUNCATE "Notification", "OutboxEvent", "PaymentAttempt", "OrderItem", "Coupon", "Order", "Product", "Customer" RESTART IDENTITY CASCADE`,
  );
  await seedDatabase(prisma);
} finally {
  await prisma.$disconnect();
}
