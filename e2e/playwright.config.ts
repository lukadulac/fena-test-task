import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, devices } from "@playwright/test";

const envFile = resolve(import.meta.dirname, "../.env");
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl?.includes("fena_test")) {
  throw new Error("TEST_DATABASE_URL must point to the fena_test database (see .env.example)");
}

const API_PORT = 3100;
const WEB_PORT = 5174;
const root = resolve(import.meta.dirname, "..");

export default defineConfig({
  testDir: "./tests",
  globalSetup: "./global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: [["list"]],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "pnpm --filter @fena/backend start",
      cwd: root,
      url: `http://localhost:${API_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        API_PORT: String(API_PORT),
        DATABASE_URL: testDatabaseUrl,
        PAYMENT_WINDOW_MINUTES: "10",
      },
    },
    {
      command: `pnpm --filter @fena/frontend exec vite --port ${WEB_PORT} --strictPort --bypass-lock`,
      cwd: root,
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        API_PROXY_TARGET: `http://localhost:${API_PORT}`,
        WEB_PORT: String(WEB_PORT),
      },
    },
  ],
});
