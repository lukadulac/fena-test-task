import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

const envFile = resolve(import.meta.dirname, "../.env");
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl) {
  throw new Error("TEST_DATABASE_URL is not set (see .env.example)");
}

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    // Tests always use the separate test database, never development data.
    // Set before the app's config loads; variables already set win over .env.
    env: { NODE_ENV: "test", DATABASE_URL: testDatabaseUrl },
    globalSetup: ["tests/global-setup.ts"],
    // Integration test files reset the same database, so they must not run in parallel.
    fileParallelism: false,
  },
});
