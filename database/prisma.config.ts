import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "prisma/config";

// Prisma 7 does not load .env automatically. Locally we use the repo-root .env;
// in Docker (migrate service) DATABASE_URL comes from docker-compose.yml.
const envFile = resolve(import.meta.dirname, "../.env");
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx src/seed.ts",
  },
  datasource: {
    // Read directly (not with Prisma's env() helper) so `prisma generate`
    // also works without a database URL, e.g. during the Docker image build.
    url: process.env.DATABASE_URL,
  },
});
