import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";

/**
 * Creates a Prisma client connected through the node-postgres driver adapter
 * (required by Prisma 7). The URL is passed in by the caller – the backend uses
 * its validated config, tests can point to the test database.
 * Create one client per process and reuse it.
 */
export function createPrismaClient(databaseUrl: string) {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl }),
  });
}
