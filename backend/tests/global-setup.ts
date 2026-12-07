import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

/**
 * Runs once before all test files: applies Prisma migrations to the test
 * database, so its schema always matches the code under test.
 * Requires the Docker Postgres (`pnpm infra:up`).
 */
export default function setup() {
  const databaseDir = resolve(import.meta.dirname, "../../database");
  const prismaBin = resolve(databaseDir, "node_modules/.bin/prisma");

  try {
    execFileSync(prismaBin, ["migrate", "deploy"], {
      cwd: databaseDir,
      env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL },
      stdio: "pipe",
    });
  } catch (error) {
    const { stdout, stderr } = error as { stdout?: Buffer; stderr?: Buffer };
    const output = [stdout?.toString(), stderr?.toString()].filter(Boolean).join("\n") || String(error);
    throw new Error(`Could not migrate the test database. Is Docker running (pnpm infra:up)?\n${output}`);
  }
}
