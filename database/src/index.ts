// Public API of the database package. The backend imports only from here.
export { createPrismaClient } from "./client";
export { seedDatabase } from "./seed-database";
export * from "./generated/prisma/client";
