try {
  (process as { loadEnvFile?: () => void }).loadEnvFile?.();
} catch {
  // .env file is optional when environment variables are already injected
}

import { sql } from "drizzle-orm";
import {
  checkDatabaseConnection,
  closeDb,
  getDb,
  resolveDbConnectionOptions,
  sanitizeDbErrorMessage,
} from "./index.ts";

export const EXPECTED_TABLES = [
  "roles",
  "users",
  "store_settings",
  "categories",
  "products",
  "inventory_batches",
  "orders",
  "order_items",
  "order_status_history",
  "audit_logs",
  "promotions",
  "stock_movements",
  "payment_webhook_events",
  "rate_limits",
  "password_reset_tokens",
];

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          error: "DATABASE_URL_UNSET",
          message:
            "DATABASE_URL is not configured. Copy .env.example to .env and set your PostgreSQL/Supabase URI.",
        },
        null,
        2,
      ),
    );
    process.exitCode = 1;
    return;
  }

  const connOpts = resolveDbConnectionOptions(connectionString);
  const { latencyMs } = await checkDatabaseConnection();

  const db = getDb();
  const tableRows = await db.execute(sql`
    SELECT tablename, rowsecurity
    FROM pg_tables
    WHERE schemaname = 'public'
      AND tablename IN (
        'roles', 'users', 'store_settings', 'categories', 'products',
        'inventory_batches', 'orders', 'order_items', 'order_status_history',
        'audit_logs', 'promotions', 'stock_movements', 'payment_webhook_events',
        'rate_limits', 'password_reset_tokens'
      )
    ORDER BY tablename ASC
  `);

  const rows = Array.isArray(tableRows) ? tableRows : [];
  const presentTables = rows.map((r) => String((r as { tablename?: unknown }).tablename));
  const missingTables = EXPECTED_TABLES.filter((t) => !presentTables.includes(t));
  const rlsEnabledCount = rows.filter((r) => Boolean((r as { rowsecurity?: unknown }).rowsecurity)).length;

  console.info(
    JSON.stringify(
      {
        ok: true,
        query: "SELECT 1",
        latencyMs,
        mode: connOpts.isPooler ? "pooler" : "direct",
        poolMax: connOpts.max,
        ssl: connOpts.ssl ?? "default",
        tablesPresent: presentTables.length,
        tablesExpected: EXPECTED_TABLES.length,
        missingTables,
        rlsEnabledCount,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((err) => {
    console.error(
      JSON.stringify(
        {
          ok: false,
          error: "DB_CONNECTION_FAILED",
          message: sanitizeDbErrorMessage(err),
        },
        null,
        2,
      ),
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
