import { afterEach, describe, expect, it, vi } from "vitest";
import { captureServerException, parseSentryDsn } from "@/lib/monitoring.server";
import { buildOptimizedMediaUrl } from "@/lib/mediaUrl";
import { runScheduledBackup } from "@/routes/api/cron.backup";
import {
  checkDatabaseConnection,
  closeDb,
  getDb,
  resolveDbConnectionOptions,
  withConnectTimeoutParam,
  withDbRetry,
  withTimeout,
} from "@/lib/db/index.ts";

const ORIG_ENV = {
  CRON_SECRET: process.env.CRON_SECRET,
  DATABASE_URL: process.env.DATABASE_URL,
  SENTRY_DSN: process.env.SENTRY_DSN,
  VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
  VITE_SUPABASE_STORAGE_BUCKET: process.env.VITE_SUPABASE_STORAGE_BUCKET,
  VITE_SUPABASE_IMAGE_TRANSFORM: process.env.VITE_SUPABASE_IMAGE_TRANSFORM,
};

afterEach(() => {
  for (const [k, v] of Object.entries(ORIG_ENV)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  vi.restoreAllMocks();
});

describe("P3 Features: Cron Backup Auth, Sentry Redaction, and CDN Image URLs", () => {
  it("fails closed (503) on /api/cron/backup when CRON_SECRET is missing or too short", async () => {
    delete process.env.CRON_SECRET;
    const req = new Request("https://fresh.sa/api/cron/backup");
    const res = await runScheduledBackup(req);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, error: "CRON_NOT_CONFIGURED" });

    process.env.CRON_SECRET = "too-short";
    const res2 = await runScheduledBackup(req);
    expect(res2.status).toBe(503);
  });

  it("rejects unauthorized cron backup calls (401) and checks DATABASE_URL after valid Bearer auth", async () => {
    process.env.CRON_SECRET = "a-very-strong-cron-secret-value-1234";
    delete process.env.DATABASE_URL;

    const badReq = new Request("https://fresh.sa/api/cron/backup", {
      headers: { Authorization: "Bearer wrong-secret-value-1234567890" },
    });
    const badRes = await runScheduledBackup(badReq);
    expect(badRes.status).toBe(401);

    const goodReq = new Request("https://fresh.sa/api/cron/backup", {
      headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
    });
    const goodRes = await runScheduledBackup(goodReq);
    // Auth passes cleanly; without DATABASE_URL it returns 503 DATABASE_NOT_CONFIGURED
    expect(goodRes.status).toBe(503);
    expect(await goodRes.json()).toEqual({ ok: false, error: "DATABASE_NOT_CONFIGURED" });
  });

  it("parses valid HTTPS Sentry DSNs and rejects insecure/invalid values", () => {
    const parsed = parseSentryDsn("https://abc123@o100.ingest.sentry.io/42");
    expect(parsed).not.toBeNull();
    expect(parsed.envelopeUrl).toBe("https://o100.ingest.sentry.io/api/42/envelope/");
    expect(parseSentryDsn("http://abc@sentry.io/42")).toBeNull();
    expect(parseSentryDsn("not-a-dsn")).toBeNull();
  });

  it("logs redacted server errors and stays dormant when SENTRY_DSN is unset", async () => {
    delete process.env.SENTRY_DSN;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await captureServerException(
      new Error("Failed connecting to postgresql://user:secretpass@db.example/postgres"),
      { authorization: "Bearer supersecret", route: "/api/test" },
    );
    expect(result).toEqual({ reported: false, reason: "not_configured" });
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const logged = errorSpy.mock.calls[0][0];
    expect(logged).not.toContain("secretpass");
    expect(logged).not.toContain("supersecret");
    expect(logged).toContain("[REDACTED]");
  });

  it("keeps standard Supabase CDN URLs by default and builds transform URLs only when enabled", () => {
    process.env.VITE_SUPABASE_URL = "https://proj.supabase.co";
    process.env.VITE_SUPABASE_STORAGE_BUCKET = "products";
    delete process.env.VITE_SUPABASE_IMAGE_TRANSFORM;

    const samplePath = "11111111-1111-4111-8111-111111111111.webp";
    const standardUrl = buildOptimizedMediaUrl(samplePath, { width: 400, quality: 80, format: "webp" });
    expect(standardUrl).toBe(
      `https://proj.supabase.co/storage/v1/object/public/products/${samplePath}`,
    );

    process.env.VITE_SUPABASE_IMAGE_TRANSFORM = "true";
    const transformedUrl = buildOptimizedMediaUrl(samplePath, { width: 400, quality: 80, format: "webp" });
    expect(transformedUrl).toBe(
      `https://proj.supabase.co/storage/v1/render/image/public/products/${samplePath}?width=400&quality=80&format=webp`,
    );
  });

  it("caches Drizzle DB on globalThis.__freshDbConnection with connect_timeout=5 and 1 ECONNRESET retry", async () => {
    process.env.DATABASE_URL =
      "postgresql://postgres.ref:pass@aws-0-us-east-1.pooler.supabase.com:6543/postgres?sslmode=require";

    const opts = resolveDbConnectionOptions(process.env.DATABASE_URL);
    expect(opts.isPooler).toBe(true);
    expect(opts.connect_timeout).toBe(5);
    expect(withConnectTimeoutParam(process.env.DATABASE_URL, 5)).toContain("connect_timeout=5");

    const db1 = getDb();
    const db2 = getDb();
    expect(db1).toBe(db2);
    expect(globalThis.__freshDbConnection?.db).toBe(db1);
    await closeDb();
    expect(globalThis.__freshDbConnection).toBeUndefined();

    // Default withDbRetry performs 1 initial attempt + 1 retry (2 total) on ECONNRESET
    const flaky = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error("socket reset"), { code: "ECONNRESET" }));
    await expect(withDbRetry(flaky, { baseDelayMs: 1 })).rejects.toThrow("socket reset");
    expect(flaky).toHaveBeenCalledTimes(2);

    // withTimeout fails fast instead of hanging until 504
    await expect(
      withTimeout(() => new Promise(() => {}), 25, "Query timed out"),
    ).rejects.toThrow("Query timed out");

    // checkDatabaseConnection handles transient ECONNRESET via single retry
    const exec = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error("reset"), { code: "ECONNRESET" }))
      .mockResolvedValueOnce([{ ok: 1 }]);
    const health = await checkDatabaseConnection({ execute: exec });
    expect(health.ok).toBe(true);
    expect(exec).toHaveBeenCalledTimes(2);
  });
});
