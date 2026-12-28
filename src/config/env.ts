import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { z } from "zod";

const envSchema = z.object({
  DISCORD_TOKEN: z.string().min(1),
  DISCORD_CLIENT_ID: z.string().min(1),
  BOT_PREFIX: z.string().min(1).default("!"),
  LAVALINK_HOST: z.string().min(1).default("127.0.0.1"),
  LAVALINK_PORT: z.coerce.number().int().positive().default(2333),
  LAVALINK_PASSWORD: z.string().min(1),
  DATABASE_URL: z.string().min(1).default("./data/hotcue.sqlite"),
  RESOLVER_ENABLED: z.stringbool().default(false),
  RESOLVER_BASE_URL: z.url().default("http://127.0.0.1:8080"),
  RESOLVER_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info")
});

export type AppConfig = z.infer<typeof envSchema>;

export function parseConfig(env: NodeJS.ProcessEnv): AppConfig {
  const filled = Object.fromEntries(Object.entries(env).filter(([, value]) => value?.trim()));
  const result = envSchema.safeParse(filled);
  if (!result.success) {
    throw new Error(`Invalid settings:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

export function loadConfig(): AppConfig {
  if (existsSync(".env")) {
    loadEnvFile(".env");
  }
  return parseConfig(process.env);
}
