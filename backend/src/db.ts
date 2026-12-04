import { createPrismaClient } from "@fena/database";
import { config } from "./config";

// One Prisma client (with its connection pool) per process – API or worker.
export const prisma = createPrismaClient(config.DATABASE_URL);
