import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";
import * as schema from "./schema.ts";

export type Database = PostgresJsDatabase<typeof schema>;

let cachedSql: Sql | null = null;
let cachedDb: Database | null = null;

/**
 * Returns a singleton PostgreSQL Drizzle client configured for external
 * PostgreSQL providers (Supabase, Neon, or standard PostgreSQL via DATABASE_URL).
 * `prepare: false` ensures compatibility with PgBouncer / Supabase Transaction Pooler.
 */
export function getDb(): Database {
  if (cachedDb) return cachedDb;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL environment variable is not configured.");
  }

  cachedSql = postgres(connectionString, {
    prepare: false,
    max: 10,
    idle_timeout: 20,
    connect_timeout: 10,
  });

  cachedDb = drizzle(cachedSql, { schema });
  return cachedDb;
}

export async function closeDb(): Promise<void> {
  if (cachedSql) {
    await cachedSql.end({ timeout: 5 });
    cachedSql = null;
    cachedDb = null;
  }
}

export { schema };
