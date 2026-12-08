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
    env: {
      NODE_ENV: "test",
      DATABASE_URL: testDatabaseUrl,
      PAYMENT_WINDOW_MINUTES: "10",
      QUEUE_PREFIX: "fena-test",
      EMAIL_RETRY_BASE_DELAY_MS: "20",
      EMAIL_FAILURE_RATE: "0",
      REFUND_FAILURE_RATE: "0",
      REFUND_RETRY_BASE_DELAY_MS: "20",
    },
    globalSetup: ["tests/global-setup.ts"],
    fileParallelism: false,
  },
});
