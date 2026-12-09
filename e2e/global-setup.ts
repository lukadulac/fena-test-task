import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

function run(command: string, args: string[], cwd: string, failure: string) {
  try {
    execFileSync(command, args, {
      cwd,
      env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL },
      stdio: "pipe",
    });
  } catch (error) {
    const { stdout, stderr } = error as { stdout?: Buffer; stderr?: Buffer };
    const output = [stdout?.toString(), stderr?.toString()].filter(Boolean).join("\n") || String(error);
    throw new Error(`${failure}\n${output}`);
  }
}

export default function globalSetup() {
  const databaseDir = resolve(import.meta.dirname, "../database");
  run(
    resolve(databaseDir, "node_modules/.bin/prisma"),
    ["migrate", "deploy"],
    databaseDir,
    "Could not migrate the test database. Is Docker running (pnpm infra:up)?",
  );
  run(
    resolve(import.meta.dirname, "node_modules/.bin/tsx"),
    ["reset-database.ts"],
    import.meta.dirname,
    "Could not reset the test database.",
  );
}
