import { defineConfig } from "drizzle-kit";

try {
  (process as { loadEnvFile?: () => void }).loadEnvFile?.();
} catch {
  // .env file is optional when environment variables are already injected
}

export default defineConfig({
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "",
  },
  strict: true,
  verbose: true,
});
