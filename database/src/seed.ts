import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createPrismaClient } from "./client";
import { seedDatabase } from "./seed-database";

// CLI entry: `pnpm db:seed` (also run by the migrate container and `prisma migrate reset`).

const envFile = resolve(import.meta.dirname, "../../.env");
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const prisma = createPrismaClient(databaseUrl);

try {
  const { customers, products } = await seedDatabase(prisma);
  console.log(`Seed done: ${customers} customers, ${products} products (existing rows kept).`);
} finally {
  await prisma.$disconnect();
}
