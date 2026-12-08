import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";

const envFile = resolve(import.meta.dirname, "../../.env");
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().positive(),
  EMAIL_FROM: z.email(),
  EMAIL_FAILURE_RATE: z.coerce.number().min(0).max(1).default(0),
  PAYMENT_WINDOW_MINUTES: z.coerce.number().int().positive().default(10),
  QUEUE_PREFIX: z.string().min(1).default("fena"),
  WORKER_DASHBOARD_PORT: z.coerce.number().int().positive().default(3001),
  EMAIL_RETRY_BASE_DELAY_MS: z.coerce.number().int().positive().default(5_000),
  REFUND_FAILURE_RATE: z.coerce.number().min(0).max(1).default(0),
  REFUND_RETRY_BASE_DELAY_MS: z.coerce.number().int().positive().default(5_000),
});

export type Config = z.infer<typeof envSchema>;

function loadConfig(): Config {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    console.error("Invalid environment configuration:\n" + z.prettifyError(result.error));
    process.exit(1);
  }
  return result.data;
}

export const config = loadConfig();
