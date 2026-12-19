import { sql } from "drizzle-orm";

const memoryRateLimitBuckets = new Map();
let testRateLimitDbOverride = null;
let warnedUnmigratedRateLimits = false;

export function setRateLimitDbOverrideForTests(executorOrNull) {
  testRateLimitDbOverride = executorOrNull || null;
}

export function resetMemoryRateLimitsForTests() {
  memoryRateLimitBuckets.clear();
  warnedUnmigratedRateLimits = false;
}

function consumeMemoryRateLimit(compositeKey, maxAttempts, windowMs, nowMs) {
  if (memoryRateLimitBuckets.size > 1000) {
    for (const [k, entry] of memoryRateLimitBuckets.entries()) {
      if (nowMs >= entry.resetAt) memoryRateLimitBuckets.delete(k);
    }
  }

  const current = memoryRateLimitBuckets.get(compositeKey);
  if (!current || nowMs >= current.resetAt) {
    memoryRateLimitBuckets.set(compositeKey, { count: 1, resetAt: nowMs + windowMs });
    return {
      allowed: true,
      retryAfterSec: 0,
      remaining: Math.max(0, maxAttempts - 1),
      store: "memory",
    };
  }

  if (current.count >= maxAttempts) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((current.resetAt - nowMs) / 1000)),
      remaining: 0,
      store: "memory",
    };
  }

  current.count += 1;
  return {
    allowed: true,
    retryAfterSec: 0,
    remaining: Math.max(0, maxAttempts - current.count),
    store: "memory",
  };
}

/**
 * Atomic PostgreSQL rate limiter safe across multiple Serverless workers.
 * Falls back to in-memory Map only when DATABASE_URL is unset or the
 * rate_limits table is not migrated/reachable in preview/test environments.
 */
export async function consumeDistributedRateLimit({
  bucket,
  key,
  maxAttempts = 15,
  windowMs = 60_000,
  nowMs = Date.now(),
  dbExecutor = null,
}) {
  const safeKey = String(key || "local").slice(0, 120);
  const compositeKey = `${bucket}:${safeKey}`.slice(0, 192);

  const executor = dbExecutor || testRateLimitDbOverride;
  const hasDbUrl = Boolean(process.env.DATABASE_URL?.trim());

  if (executor || hasDbUrl) {
    try {
      let targetDb = executor;
      if (!targetDb) {
        const { getDb } = await import("@/lib/db/index.ts");
        targetDb = getDb();
      }

      const nowIso = new Date(nowMs).toISOString();
      const nextResetIso = new Date(nowMs + windowMs).toISOString();

      const result = await targetDb.execute(sql`
        INSERT INTO "rate_limits" ("key", "count", "reset_at")
        VALUES (${compositeKey}, 1, ${nextResetIso})
        ON CONFLICT ("key") DO UPDATE SET
          "count" = CASE
            WHEN "rate_limits"."reset_at" <= ${nowIso} THEN 1
            WHEN "rate_limits"."count" >= ${maxAttempts} THEN ${maxAttempts + 1}
            ELSE "rate_limits"."count" + 1
          END,
          "reset_at" = CASE
            WHEN "rate_limits"."reset_at" <= ${nowIso} THEN ${nextResetIso}
            ELSE "rate_limits"."reset_at"
          END
        RETURNING "count", "reset_at"
      `);

      const row = Array.isArray(result) ? result[0] : result?.rows?.[0];
      if (row) {
        const count = Number(row.count ?? 1);
        const resetAtRaw = row.reset_at ?? row.resetAt;
        const resetAtMs = resetAtRaw ? new Date(resetAtRaw).getTime() : nowMs + windowMs;

        if (count > maxAttempts) {
          return {
            allowed: false,
            retryAfterSec: Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000)),
            remaining: 0,
            store: "postgres",
          };
        }

        return {
          allowed: true,
          retryAfterSec: 0,
          remaining: Math.max(0, maxAttempts - count),
          store: "postgres",
        };
      }
    } catch (err) {
      const { getPgErrorCode, isTransientDbError } = await import("@/lib/db/index.ts");
      const code = getPgErrorCode(err);
      if (code === "42P01" || isTransientDbError(err)) {
        if (!warnedUnmigratedRateLimits && process.env.NODE_ENV !== "test") {
          warnedUnmigratedRateLimits = true;
          console.warn("[FRESH] PostgreSQL rate_limits fallback to memory store:", code || err?.message);
        }
      } else {
        throw err;
      }
    }
  }

  return consumeMemoryRateLimit(compositeKey, maxAttempts, windowMs, nowMs);
}
