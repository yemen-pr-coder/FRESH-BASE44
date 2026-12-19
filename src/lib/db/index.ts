import { sql } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";
import * as schema from "./schema.ts";

export type Database = PostgresJsDatabase<typeof schema>;

export interface DbConnectionOptions {
  isPooler: boolean;
  prepare: false;
  max: number;
  idle_timeout: number;
  connect_timeout: number;
  max_lifetime: number;
  ssl?: "require" | false;
}

const TRANSIENT_PG_CODES = new Set([
  "08000",
  "08001",
  "08003",
  "08004",
  "08006",
  "57P01",
  "57P02",
  "57P03",
  "53300",
]);

const TRANSIENT_NODE_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EPIPE",
  "EAI_AGAIN",
  "CONNECT_TIMEOUT",
  "CONNECTION_CLOSED",
  "CONNECTION_ENDED",
]);

let cachedSql: Sql | null = null;
let cachedDb: Database | null = null;

export function getPgErrorCode(err: unknown): string {
  if (!err || typeof err !== "object") return "";
  const record = err as { code?: unknown; cause?: { code?: unknown } };
  return String(record.cause?.code ?? record.code ?? "");
}

/**
 * Strips any PostgreSQL credentials/URLs from error strings so secrets never leak
 * into server logs, API responses, or health endpoints, while surfacing cause codes.
 */
export function sanitizeDbErrorMessage(err: unknown): string {
  const errObj = err && typeof err === "object" ? (err as { message?: unknown; cause?: { code?: unknown; message?: unknown } }) : null;
  const rawMessage = err instanceof Error ? err.message : String(err ?? "Database error");
  const causeCode = errObj?.cause?.code ? String(errObj.cause.code) : "";
  const causeMsg = errObj?.cause?.message ? String(errObj.cause.message) : "";

  const combined =
    causeMsg && !rawMessage.includes(causeMsg)
      ? `${causeCode ? `[${causeCode}] ` : ""}${causeMsg} (${rawMessage.split("\n")[0]})`
      : `${causeCode && !rawMessage.includes(causeCode) ? `[${causeCode}] ` : ""}${rawMessage}`;

  return combined
    .replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, "postgresql://[REDACTED]")
    .replace(/(password|secret|token)=([^\s&;"'`]+)/gi, "$1=[REDACTED]");
}

/**
 * Inspects DATABASE_URL and derives Serverless-safe PostgreSQL pooler & TLS defaults:
 * - Detects Supabase Transaction Pooler (port 6543 / pooler host / pgbouncer=true)
 * - Caps concurrent connections per Vercel Serverless worker (`max: 3` for pooler)
 * - Keeps `prepare: false` for Supavisor / PgBouncer transaction mode compatibility
 * - Enables TLS (`ssl: "require"`) for cloud hosts (Supabase / Neon) unless explicitly disabled
 */
export function resolveDbConnectionOptions(connectionString: string): DbConnectionOptions {
  let isPooler = false;
  let ssl: "require" | false | undefined;

  try {
    const parsed = new URL(connectionString);
    const host = parsed.hostname.toLowerCase();
    const port = parsed.port;
    const sslMode = parsed.searchParams.get("sslmode")?.toLowerCase();
    const pgbouncer = parsed.searchParams.get("pgbouncer")?.toLowerCase();

    isPooler =
      port === "6543" ||
      host.includes("pooler.") ||
      pgbouncer === "true";

    const isLocalHost =
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "postgres" ||
      host === "db";

    if (sslMode === "disable") {
      ssl = false;
    } else if (sslMode === "require" || sslMode === "verify-full" || sslMode === "verify-ca") {
      ssl = "require";
    } else if (isLocalHost) {
      ssl = false;
    } else if (
      host.endsWith(".supabase.co") ||
      host.endsWith(".supabase.com") ||
      host.endsWith(".neon.tech")
    ) {
      ssl = "require";
    }
  } catch {
    isPooler = connectionString.includes(":6543") || connectionString.includes("pgbouncer=true");
  }

  return {
    isPooler,
    prepare: false,
    max: isPooler ? 3 : 10,
    idle_timeout: isPooler ? 10 : 20,
    connect_timeout: 10,
    max_lifetime: isPooler ? 300 : 900,
    ...(ssl !== undefined ? { ssl } : {}),
  };
}

export function isTransientDbError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as { code?: unknown; cause?: { code?: unknown }; message?: unknown };
  const code = String(record.code ?? record.cause?.code ?? "");
  if (TRANSIENT_PG_CODES.has(code) || TRANSIENT_NODE_CODES.has(code)) {
    return true;
  }
  const msg = String(record.message ?? "");
  return /ECONNRESET|ETIMEDOUT|CONNECT_TIMEOUT|Connection terminated unexpectedly/i.test(msg);
}

export async function withDbRetry<T>(
  operation: () => Promise<T>,
  { maxAttempts = 3, baseDelayMs = 150 }: { maxAttempts?: number; baseDelayMs?: number } = {},
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts || !isTransientDbError(err)) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, baseDelayMs * attempt));
    }
  }
  throw lastError;
}

/**
 * Returns a singleton PostgreSQL Drizzle client configured for external
 * PostgreSQL providers (Supabase Transaction Pooler 6543, Session Pooler, Direct 5432, or Neon).
 */
export function getDb(): Database {
  if (cachedDb) return cachedDb;

  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error("DATABASE_URL environment variable is not configured.");
  }

  const opts = resolveDbConnectionOptions(connectionString);
  cachedSql = postgres(connectionString, {
    prepare: opts.prepare,
    max: opts.max,
    idle_timeout: opts.idle_timeout,
    connect_timeout: opts.connect_timeout,
    max_lifetime: opts.max_lifetime,
    ...(opts.ssl !== undefined ? { ssl: opts.ssl } : {}),
  });

  cachedDb = drizzle(cachedSql, { schema });
  return cachedDb;
}

export async function checkDatabaseConnection(dbInstance?: {
  execute: (query: ReturnType<typeof sql>) => Promise<unknown>;
}): Promise<{ ok: true; latencyMs: number }> {
  const client = dbInstance ?? getDb();
  const startedAt = Date.now();
  await withDbRetry(() => client.execute(sql`SELECT 1`));
  return { ok: true, latencyMs: Date.now() - startedAt };
}

export async function closeDb(): Promise<void> {
  if (cachedSql) {
    await cachedSql.end({ timeout: 5 });
    cachedSql = null;
    cachedDb = null;
  }
}

export { schema };
