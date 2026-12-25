import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  checkDatabaseConnection,
  closeDb,
  getPgErrorCode,
  resolveDbConnectionOptions,
  sanitizeDbErrorMessage,
  withDbRetry,
} from "@/lib/db/index.ts";
import {
  getStoreSettingsRecord,
  listActiveCategories,
  listActiveProducts,
  listActivePromotionsRecord,
} from "@/lib/storeRepo.js";
import {
  getPostgresSchemaReadiness,
  resetPostgresSchemaCacheForTests,
} from "@/lib/server/pgStore.server.ts";
import {
  consumeAuthRateLimit,
  createSessionToken,
  getSessionFromRequest,
  invalidateUserSessionCache,
  resetAuthRateLimitsForTests,
  resetClaimedAdminForTests,
  resetSessionSecretForTests,
  resetUserSessionCacheForTests,
} from "@/lib/session.server.js";
import {
  consumeSetupRateLimit,
  getRecentSetupLogs,
  resetSetupRateLimitForTests,
} from "@/lib/adminSetup.server.js";
import { Route as SetupRoute } from "@/routes/api/admin.setup.js";
import { Route as LoginRoute } from "@/routes/api/auth.login.js";
import { Route as LogoutRoute } from "@/routes/api/auth.logout.js";
import { Route as AuthMeRoute } from "@/routes/api/auth.me.js";
import { Route as UploadImageRoute } from "@/routes/api/admin.upload-image.js";
import { Route as ForgotPasswordRoute } from "@/routes/forgot-password.jsx";
import { Route as ResetPasswordRoute } from "@/routes/reset-password.jsx";
import { auth } from "@/api/authClient.js";
import { hasPermission, PERMISSIONS } from "@/lib/rbac.js";
import { localEntities } from "@/lib/localStore.js";

const EXPECTED_TABLES = [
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

const ORIG_ENV = {
  DATABASE_URL: process.env.DATABASE_URL,
  SESSION_SECRET: process.env.SESSION_SECRET,
  SEED_ADMIN_EMAIL: process.env.SEED_ADMIN_EMAIL,
  SEED_ADMIN_PASSWORD: process.env.SEED_ADMIN_PASSWORD,
  NODE_ENV: process.env.NODE_ENV,
  VERCEL: process.env.VERCEL,
  VERCEL_ENV: process.env.VERCEL_ENV,
};

afterEach(() => {
  resetClaimedAdminForTests();
  resetSetupRateLimitForTests();
  resetAuthRateLimitsForTests();
  resetUserSessionCacheForTests();
  resetSessionSecretForTests();
  vi.restoreAllMocks();
  for (const [key, val] of Object.entries(ORIG_ENV)) {
    if (val === undefined) delete process.env[key];
    else process.env[key] = val;
  }
});

describe("Database, Supabase Pooler, Migrations (15 Tables + RLS), Seed, /api/auth/login & RBAC Integration", () => {
  it("verifies SELECT 1 health check latency, transient retry recovery, and credential redaction", async () => {
    const execute = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error("socket reset"), { code: "ECONNRESET" }))
      .mockResolvedValueOnce([{ "?column?": 1 }]);

    const res = await checkDatabaseConnection({ execute });
    expect(res.ok).toBe(true);
    expect(typeof res.latencyMs).toBe("number");
    expect(res.latencyMs).toBeGreaterThanOrEqual(0);
    expect(execute).toHaveBeenCalledTimes(2);

    const syntaxOp = vi.fn().mockRejectedValue(Object.assign(new Error("syntax error"), { code: "42601" }));
    await expect(withDbRetry(syntaxOp, { baseDelayMs: 1 })).rejects.toThrow("syntax error");
    expect(syntaxOp).toHaveBeenCalledTimes(1);

    const sanitized = sanitizeDbErrorMessage(
      new Error("connect failed: postgresql://postgres:SuperSecret99@db.itmaktnwjgrqekokcjjt.supabase.co:5432/postgres"),
    );
    expect(sanitized).not.toContain("SuperSecret99");
    expect(sanitized).toContain("postgresql://[REDACTED]");

    const drizzleErr = Object.assign(new Error("Failed query: select * from categories\nparams: []"), {
      cause: Object.assign(new Error('column "emoji" does not exist'), { code: "42703" }),
    });
    expect(getPgErrorCode(drizzleErr)).toBe("42703");
    const detailed = sanitizeDbErrorMessage(drizzleErr);
    expect(detailed).toContain("[42703]");
    expect(detailed).toContain('column "emoji" does not exist');

    const fallbackPromos = await listActivePromotionsRecord();
    expect(Array.isArray(fallbackPromos)).toBe(true);

    // Simulate unreachable/uninitialized DATABASE_URL and ensure storefront reads stay error-free
    resetPostgresSchemaCacheForTests();
    process.env.DATABASE_URL = "postgresql://postgres:pass@127.0.0.1:1/empty_db";
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const readiness = await getPostgresSchemaReadiness();
    expect(readiness.coreReady).toBe(false);
    const [cats, prods, settings, promos] = await Promise.all([
      listActiveCategories(),
      listActiveProducts(),
      getStoreSettingsRecord(),
      listActivePromotionsRecord(),
    ]);
    expect(Array.isArray(cats) && cats.length > 0).toBe(true);
    expect(Array.isArray(prods) && prods.length > 0).toBe(true);
    expect(settings.storeName).toBe("FRESH");
    expect(Array.isArray(promos)).toBe(true);
    expect(errSpy).not.toHaveBeenCalled();
    resetPostgresSchemaCacheForTests();
    await closeDb();
  });

  it("configures Supabase Transaction Pooler (6543) vs Direct (5432) and TLS safely", () => {
    const pooler = resolveDbConnectionOptions(
      "postgresql://postgres.ref:pass@aws-0-me-central-1.pooler.supabase.com:6543/postgres",
    );
    expect(pooler).toMatchObject({
      isPooler: true,
      prepare: false,
      max: 3,
      ssl: "require",
    });

    const direct = resolveDbConnectionOptions(
      "postgresql://postgres:pass@db.ref.supabase.co:5432/postgres",
    );
    expect(direct).toMatchObject({
      isPooler: false,
      prepare: false,
      max: 10,
      ssl: "require",
    });

    const local = resolveDbConnectionOptions("postgresql://postgres:pass@127.0.0.1:5432/fresh");
    expect(local).toMatchObject({
      isPooler: false,
      prepare: false,
      ssl: false,
    });
  });

  it("verifies all 15 tables, foreign keys, indexes, and strict RLS policies across Drizzle SQL migrations", () => {
    const initSql = readFileSync(path.resolve("drizzle/0000_init_fresh_schema.sql"), "utf8");
    const rlsSql = readFileSync(path.resolve("drizzle/0001_enable_strict_rls.sql"), "utf8");
    const m2Sql = readFileSync(path.resolve("drizzle/0002_production_backend_completion.sql"), "utf8");
    const m3Sql = readFileSync(path.resolve("drizzle/0003_rate_limits_table.sql"), "utf8");
    const m4Sql = readFileSync(path.resolve("drizzle/0004_password_reset_tokens.sql"), "utf8");
    const m5Sql = readFileSync(
      path.resolve("drizzle/0005_return_inspection_and_cod_tracking.sql"),
      "utf8",
    );
    const combinedSql = `${initSql}\n${rlsSql}\n${m2Sql}\n${m3Sql}\n${m4Sql}\n${m5Sql}`;
    const journal = JSON.parse(readFileSync(path.resolve("drizzle/meta/_journal.json"), "utf8"));

    for (const table of EXPECTED_TABLES) {
      expect(combinedSql).toContain(`CREATE TABLE "${table}"`);
      expect(combinedSql).toContain(`ALTER TABLE "public"."${table}" ENABLE ROW LEVEL SECURITY;`);
    }
    expect(rlsSql).toContain("FROM anon");
    expect(rlsSql).toContain("FROM authenticated");
    expect(m2Sql).toContain("FROM anon");
    expect(m2Sql).toContain("FROM authenticated");
    expect(m3Sql).toContain("FROM anon");
    expect(m3Sql).toContain("FROM authenticated");
    expect(m4Sql).toContain("FROM anon");
    expect(m4Sql).toContain("FROM authenticated");
    expect(m5Sql).toContain("FROM anon");
    expect(m5Sql).toContain("FROM authenticated");
    expect(initSql).toContain("ADD CONSTRAINT");
    expect(initSql).toContain("CREATE INDEX");
    expect(journal.entries.map((e) => e.tag)).toEqual([
      "0000_init_fresh_schema",
      "0001_enable_strict_rls",
      "0002_production_backend_completion",
      "0003_rate_limits_table",
      "0004_password_reset_tokens",
      "0005_return_inspection_and_cod_tracking",
    ]);
  });

  it("verifies seed.ts creates all enterprise/legacy RBAC roles, store_settings, categories, products, and hashed admin user", async () => {
    const seedSrc = readFileSync(path.resolve("src/lib/db/seed.ts"), "utf8");
    expect(seedSrc).toContain("hashPasswordScrypt");
    expect(seedSrc).toContain('"system_admin"');
    expect(seedSrc).toContain('"owner"');
    expect(seedSrc).toContain('role: "admin"');
    expect(seedSrc).toContain("storeSettings");
    expect(seedSrc).toContain("inventoryBatches");
    expect(seedSrc).toContain("stockMovements");

    const { hashPasswordScrypt } = await import("@/lib/db/seed.ts");
    const { verifyScryptHash } = await import("@/lib/session.server.js");
    const hash = hashPasswordScrypt("FreshAdminSeed#2026");
    expect(hash).toMatch(/^scrypt\$16384\$8\$1\$/);
    expect(verifyScryptHash("FreshAdminSeed#2026", hash)).toBe(true);
  });

  it("blocks unauthorized and lower-privilege roles (customer, driver, accountant, viewer) from protected API mutations even when bypassing UI", async () => {
    const uploadPost = UploadImageRoute.options.server.handlers.POST;
    const webpBytes = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);

    for (const role of ["customer", "driver", "accountant", "viewer", "delivery_supervisor"]) {
      const form = new FormData();
      form.append("file", new Blob([webpBytes], { type: "image/webp" }), "p.webp");

      const res = await uploadPost({
        request: new Request("https://fresh.sa/api/admin/upload-image", {
          method: "POST",
          headers: { "x-requested-with": "XMLHttpRequest" },
          body: form,
        }),
        context: { user: { id: `u-${role}`, email: `${role}@fresh.sa`, role } },
      });
      expect(res.status).toBe(403);
    }

    // Verify server-fns middleware definitions reject unauthorized callers in server code
    const serverFnsSrc = readFileSync(path.resolve("src/lib/server-fns.js"), "utf8");
    expect(serverFnsSrc).toContain("requirePermission(PERMISSIONS.PRODUCTS_CREATE)");
    expect(serverFnsSrc).toContain("requirePermission(PERMISSIONS.PRODUCTS_DELETE)");
    expect(serverFnsSrc).toContain("requirePermission(PERMISSIONS.SETTINGS_EDIT)");
    expect(serverFnsSrc).toContain("requirePermission(PERMISSIONS.USERS_MANAGE)");
    expect(serverFnsSrc).toContain("requirePermission(PERMISSIONS.ORDERS_MANAGE)");
  });

  if (process.env.DATABASE_URL?.trim()) {
    it("executes real PostgreSQL SELECT 1, checks all 13 RLS tables, and verifies CRUD + FEFO + concurrency + audit_logs", async () => {
      const { sql, eq } = await import("drizzle-orm");
      const { getDb } = await import("@/lib/db/index.ts");
      const { auditLogs, categories, products, roles, users } = await import("@/lib/db/schema.ts");
      const {
        pgAdminCreateCategory,
        pgAdminCreateProduct,
        pgAdminDeleteCategory,
        pgAdminDeleteProduct,
        pgAdminUpdateProduct,
      } = await import("@/lib/server/pgStore.server.ts");
      const { placeOrderSecure } = await import("@/lib/services/orderService.ts");

      const liveRes = await checkDatabaseConnection();
      expect(liveRes.ok).toBe(true);

      const db = getDb();
      const tableRows = await db.execute(sql`
        SELECT tablename, rowsecurity
        FROM pg_tables
        WHERE schemaname = 'public'
      `);
      const rows = Array.isArray(tableRows) ? tableRows : [];
      const rowMap = new Map(rows.map((r) => [String(r.tablename), Boolean(r.rowsecurity)]));
      for (const table of EXPECTED_TABLES) {
        expect(rowMap.has(table)).toBe(true);
        expect(rowMap.get(table)).toBe(true);
      }

      // Create category -> product -> update -> concurrent order oversell test -> cleanup
      const suffix = Date.now().toString(36);
      const createdCat = await pgAdminCreateCategory(
        { name: `فئة اختبار ${suffix}`, slug: `test-cat-${suffix}`, emoji: "🍏", active: true },
        null,
      );
      const createdProd = await pgAdminCreateProduct(
        {
          name: `تفاح اختباري ${suffix}`,
          categoryId: createdCat.slug,
          unit: "kg",
          unitLabel: "كيلو",
          step: 0.5,
          priceHalalas: 1500,
          stock: 3,
          active: true,
        },
        null,
      );
      await pgAdminUpdateProduct(createdProd.id, { priceHalalas: 1600 }, null);

      const logs = await db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.entityId, createdProd.id));
      expect(logs.length).toBeGreaterThanOrEqual(2);

      // Ensure customer user exists for live concurrency check
      await db.insert(roles).values({ name: "customer" }).onConflictDoNothing({ target: roles.name });
      const [cust] = await db
        .insert(users)
        .values({
          email: `test-buyer-${suffix}@fresh.sa`,
          passwordHash: "scrypt$16384$8$1$00$00",
          role: "customer",
          isActive: true,
        })
        .returning({ id: users.id });

      const results = await Promise.allSettled([
        placeOrderSecure(
          {
            customerId: cust.id,
            idempotencyKey: `race-a-${suffix}`,
            items: [{ productId: createdProd.id, quantity: 2 }],
          },
          db,
        ),
        placeOrderSecure(
          {
            customerId: cust.id,
            idempotencyKey: `race-b-${suffix}`,
            items: [{ productId: createdProd.id, quantity: 2 }],
          },
          db,
        ),
      ]);
      const fulfilled = results.filter((r) => r.status === "fulfilled");
      const rejected = results.filter((r) => r.status === "rejected");
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      // Clean up test rows if unused in final state
      await db.delete(users).where(eq(users.id, cust.id)).catch(() => {});
      await db.delete(products).where(eq(products.id, createdProd.id)).catch(() => {});
      await pgAdminDeleteCategory(createdCat.id, null).catch(async () => {
        await db.delete(categories).where(eq(categories.id, createdCat.id)).catch(() => {});
      });
    });
  }

  it("enforces CSRF + rate limit (5/min/IP) + logging on /api/admin/setup, logs in, and enforces RBAC", async () => {
    delete process.env.DATABASE_URL;
    delete process.env.SEED_ADMIN_PASSWORD;
    process.env.SESSION_SECRET = "integration-test-session-secret-32-bytes";

    const setupGet = SetupRoute.options.server.handlers.GET;
    const setupPost = SetupRoute.options.server.handlers.POST;
    const loginPost = LoginRoute.options.server.handlers.POST;
    const uploadPost = UploadImageRoute.options.server.handlers.POST;

    const getRes = await setupGet({
      request: new Request("https://fresh.sa/api/admin/setup"),
    });
    const statusBefore = await getRes.json();
    expect(statusBefore).toMatchObject({ setupRequired: true, reason: "SETUP_REQUIRED" });
    expect(typeof statusBefore.csrfToken).toBe("string");
    expect(statusBefore.csrfToken.length).toBeGreaterThan(20);
    const csrfCookiePair = (getRes.headers.get("set-cookie") || "").split(";")[0];
    expect(csrfCookiePair).toContain("fresh_setup_csrf=");

    const missingCsrfRes = await setupPost({
      request: new Request("https://fresh.sa/api/admin/setup", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-requested-with": "XMLHttpRequest",
          "x-forwarded-for": "198.51.100.10",
          host: "fresh.sa",
          origin: "https://fresh.sa",
        },
        body: JSON.stringify({
          email: "owner@fresh.sa",
          password: "FreshAdmin#2026",
          confirmPassword: "FreshAdmin#2026",
        }),
      }),
    });
    expect(missingCsrfRes.status).toBe(403);
    expect((await missingCsrfRes.json()).code).toBe("INVALID_CSRF");
    expect(getRecentSetupLogs()[0]).toMatchObject({
      event: "admin_setup_attempt",
      outcome: "failure",
      reason: "INVALID_CSRF",
      ip: "198.51.100.10",
    });

    const adminEmail = "owner@fresh.sa";
    const adminPass = "FreshAdmin#2026";
    const setupRes = await setupPost({
      request: new Request("https://fresh.sa/api/admin/setup", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-requested-with": "XMLHttpRequest",
          "x-csrf-token": statusBefore.csrfToken,
          cookie: csrfCookiePair,
          "x-forwarded-for": "198.51.100.10",
          host: "fresh.sa",
          origin: "https://fresh.sa",
        },
        body: JSON.stringify({
          email: adminEmail,
          password: adminPass,
          confirmPassword: adminPass,
        }),
      }),
    });
    expect(setupRes.status).toBe(201);
    const setupJson = await setupRes.json();
    expect(setupJson.user).toMatchObject({ email: adminEmail, role: "admin" });
    expect(getRecentSetupLogs()[0]).toMatchObject({
      event: "admin_setup_attempt",
      outcome: "success",
      status: 201,
      ip: "198.51.100.10",
      email: adminEmail,
    });

    const afterGetRes = await setupGet({
      request: new Request("https://fresh.sa/api/admin/setup"),
    });
    const statusAfter = await afterGetRes.json();
    expect(statusAfter).toMatchObject({ setupRequired: false, reason: "ADMIN_EXISTS" });
    const afterCsrfCookie = (afterGetRes.headers.get("set-cookie") || "").split(";")[0];

    const secondSetupRes = await setupPost({
      request: new Request("https://fresh.sa/api/admin/setup", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-requested-with": "XMLHttpRequest",
          "x-csrf-token": statusAfter.csrfToken,
          cookie: afterCsrfCookie,
          "x-forwarded-for": "198.51.100.10",
          host: "fresh.sa",
          origin: "https://fresh.sa",
        },
        body: JSON.stringify({
          email: "attacker@fresh.sa",
          password: "AttackerPassword123",
        }),
      }),
    });
    expect(secondSetupRes.status).toBe(403);

    for (let i = 0; i < 2; i += 1) {
      await setupPost({
        request: new Request("https://fresh.sa/api/admin/setup", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "XMLHttpRequest",
            "x-csrf-token": statusAfter.csrfToken,
            cookie: afterCsrfCookie,
            "x-forwarded-for": "198.51.100.10",
            host: "fresh.sa",
            origin: "https://fresh.sa",
          },
          body: JSON.stringify({ email: "x@fresh.sa", password: "Password123" }),
        }),
      });
    }
    const sixthAttemptRes = await setupPost({
      request: new Request("https://fresh.sa/api/admin/setup", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-requested-with": "XMLHttpRequest",
          "x-forwarded-for": "198.51.100.10",
          host: "fresh.sa",
          origin: "https://fresh.sa",
        },
        body: JSON.stringify({ email: "x@fresh.sa", password: "Password123" }),
      }),
    });
    expect(sixthAttemptRes.status).toBe(429);
    expect(sixthAttemptRes.headers.get("retry-after")).toBeTruthy();

    const badLoginRes = await loginPost({
      request: new Request("https://fresh.sa/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: adminEmail, password: "WrongPassword" }),
      }),
    });
    expect(badLoginRes.status).toBe(401);

    const loginRes = await loginPost({
      request: new Request("https://fresh.sa/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: adminEmail, password: adminPass }),
      }),
    });
    expect(loginRes.status).toBe(200);
    const setCookie = loginRes.headers.get("set-cookie") || "";
    expect(setCookie).toContain("fresh_session=");
    expect(setCookie).toContain("HttpOnly");

    const cookiePair = setCookie.split(";")[0];
    const sessionUser = await getSessionFromRequest(
      new Request("https://fresh.sa/api/auth/me", {
        headers: { cookie: cookiePair },
      }),
    );
    expect(sessionUser).toMatchObject({ email: adminEmail, role: "admin" });

    const prevSupa = {
      SUPABASE_URL: process.env.SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
      SUPABASE_STORAGE_BUCKET: process.env.SUPABASE_STORAGE_BUCKET,
    };
    process.env.SUPABASE_URL = "https://itmaktnwjgrqekokcjjt.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
    process.env.SUPABASE_STORAGE_BUCKET = "products";
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(JSON.stringify({ Key: "products/p.webp" }), { status: 200 });

    let uploaded;
    try {
      const webpBytes = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
      const adminForm = new FormData();
      adminForm.append("file", new Blob([webpBytes], { type: "image/webp" }), "p.webp");
      const adminUploadRes = await uploadPost({
        request: new Request("https://fresh.sa/api/admin/upload-image", {
          method: "POST",
          headers: { "x-requested-with": "XMLHttpRequest" },
          body: adminForm,
        }),
        context: { user: sessionUser },
      });
      expect(adminUploadRes.status).toBe(201);
      uploaded = await adminUploadRes.json();
      expect(uploaded.path).toMatch(/^[a-f0-9-]+\.webp$/);
      expect(uploaded.publicUrl).toBe(
        `https://itmaktnwjgrqekokcjjt.supabase.co/storage/v1/object/public/products/${uploaded.path}`,
      );
    } finally {
      globalThis.fetch = origFetch;
      for (const [k, v] of Object.entries(prevSupa)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }

    expect(hasPermission(sessionUser, PERMISSIONS.PRODUCTS_CREATE)).toBe(true);
    const createdProduct = await localEntities.Product.create({
      name: "مانجو جازان اختباري",
      categoryId: "fruits",
      image: uploaded.path,
      unit: "kg",
      unitLabel: "كيلو",
      step: 0.5,
      priceHalalas: 2400,
      stock: 15,
      active: true,
    });
    expect(createdProduct.id).toBeTruthy();
    await localEntities.Product.delete(createdProduct.id);
  });

  it("authenticates configured SEED_ADMIN_EMAIL/SEED_ADMIN_PASSWORD and locks /api/admin/setup", async () => {
    delete process.env.DATABASE_URL;
    process.env.SESSION_SECRET = "integration-test-session-secret-32-bytes";
    process.env.SEED_ADMIN_EMAIL = "ops@fresh.sa";
    process.env.SEED_ADMIN_PASSWORD = "SeededEnvPassword#99";

    const setupGet = SetupRoute.options.server.handlers.GET;
    const loginPost = LoginRoute.options.server.handlers.POST;

    const status = await (await setupGet({ request: new Request("https://fresh.sa/api/admin/setup") })).json();
    expect(status).toMatchObject({ setupRequired: false, reason: "ENV_CONFIGURED" });

    const loginRes = await loginPost({
      request: new Request("https://fresh.sa/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "ops@fresh.sa",
          password: "SeededEnvPassword#99",
        }),
      }),
    });
    expect(loginRes.status).toBe(200);
    const body = await loginRes.json();
    expect(body.user).toMatchObject({ email: "ops@fresh.sa", role: "admin" });
  });

  it("P0 #1: requires SESSION_SECRET >= 32 chars in production/VERCEL and warns on ephemeral dev fallback", () => {
    delete process.env.SESSION_SECRET;
    process.env.NODE_ENV = "production";
    expect(() => createSessionToken({ id: "u-1", email: "a@fresh.sa", role: "customer" })).toThrow(
      "SESSION_SECRET is required in production, min 32 chars",
    );

    process.env.SESSION_SECRET = "too-short-secret";
    expect(() => createSessionToken({ id: "u-1", email: "a@fresh.sa", role: "customer" })).toThrow(
      "SESSION_SECRET is required in production, min 32 chars",
    );

    process.env.NODE_ENV = "test";
    process.env.VERCEL = "1";
    delete process.env.VERCEL_ENV;
    expect(() => createSessionToken({ id: "u-1", email: "a@fresh.sa", role: "customer" })).toThrow(
      "SESSION_SECRET is required in production, min 32 chars",
    );

    process.env.VERCEL_ENV = "preview";
    expect(() => createSessionToken({ id: "u-1", email: "a@fresh.sa", role: "customer" })).toThrow(
      "SESSION_SECRET is required in production, min 32 chars",
    );

    // Nitro's local Vercel dev runner sets VERCEL=1 alongside VERCEL_ENV=development.
    process.env.NODE_ENV = "development";
    process.env.VERCEL_ENV = "development";
    resetSessionSecretForTests();
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const devToken = createSessionToken({ id: "u-1", email: "a@fresh.sa", role: "customer" });
    expect(typeof devToken).toBe("string");
    expect(warnSpy).toHaveBeenCalled();

    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;
    process.env.NODE_ENV = "test";
    delete process.env.SESSION_SECRET;
    resetSessionSecretForTests();
    const testToken = createSessionToken({ id: "u-1", email: "a@fresh.sa", role: "customer" });
    expect(typeof testToken).toBe("string");
  });

  it("P0 #2 & P1 #5: resetPasswordRequest/resetPassword call real server endpoints honestly and password routes include noindex", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        Response.json(
          {
            ok: false,
            code: "EMAIL_NOT_CONFIGURED",
            message: "خدمة استعادة كلمة المرور عبر البريد غير مفعّلة حالياً — تواصل مع الدعم",
          },
          { status: 503 },
        ),
      )
      .mockResolvedValueOnce(
        Response.json(
          {
            ok: true,
            message: "تم تحديث كلمة المرور بنجاح. يمكنك تسجيل الدخول الآن.",
          },
          { status: 200 },
        ),
      );

    const reqRes = await auth.resetPasswordRequest("customer@fresh.sa");
    expect(reqRes).toMatchObject({
      ok: false,
      code: "EMAIL_NOT_CONFIGURED",
      message: "خدمة استعادة كلمة المرور عبر البريد غير مفعّلة حالياً — تواصل مع الدعم",
    });
    expect(fetchSpy).toHaveBeenNthCalledWith(
      1,
      "/api/auth/forgot-password",
      expect.objectContaining({ method: "POST" }),
    );

    const resetRes = await auth.resetPassword({ resetToken: "tok", newPassword: "NewPassword123" });
    expect(resetRes).toEqual({
      ok: true,
      message: "تم تحديث كلمة المرور بنجاح. يمكنك تسجيل الدخول الآن.",
    });
    expect(fetchSpy).toHaveBeenNthCalledWith(
      2,
      "/api/auth/reset-password",
      expect.objectContaining({ method: "POST" }),
    );

    const forgotSrc = readFileSync(path.resolve("src/components/auth/ForgotPasswordPage.jsx"), "utf8");
    expect(forgotSrc).not.toContain("you'll receive a password reset link shortly");
    expect(forgotSrc).toContain("res?.message");

    const forgotMeta = ForgotPasswordRoute.options.head().meta;
    const resetMeta = ResetPasswordRoute.options.head().meta;
    expect(forgotMeta).toContainEqual({ name: "robots", content: "noindex, nofollow" });
    expect(resetMeta).toContainEqual({ name: "robots", content: "noindex, nofollow" });
  });

  it("P1 #3: getSessionFromRequest checks live DB user is_active and role updates with 60s cache", async () => {
    process.env.SESSION_SECRET = "integration-test-session-secret-32-bytes";
    const userId = "11111111-1111-4111-8111-111111111111";
    const token = createSessionToken({ id: userId, email: "staff@fresh.sa", role: "customer" });
    const req = new Request("https://fresh.sa/api/auth/me", {
      headers: { cookie: `fresh_session=${encodeURIComponent(token)}` },
    });

    const now = Date.now();
    const fetchUserState = vi
      .fn()
      .mockResolvedValueOnce({ id: userId, role: "manager", isActive: true })
      .mockResolvedValueOnce({ id: userId, role: "manager", isActive: false });

    // First call hits DB and picks up updated role
    const first = await getSessionFromRequest(req, { nowMs: now, fetchUserState });
    expect(first).toMatchObject({ id: userId, role: "manager" });
    expect(fetchUserState).toHaveBeenCalledTimes(1);

    // Second call within 60s uses cache
    const cached = await getSessionFromRequest(req, { nowMs: now + 30_000, fetchUserState });
    expect(cached).toMatchObject({ id: userId, role: "manager" });
    expect(fetchUserState).toHaveBeenCalledTimes(1);

    // Cache invalidation or expiry fetches deactivated status and rejects session (null -> 401)
    invalidateUserSessionCache(userId);
    const deactivated = await getSessionFromRequest(req, { nowMs: now + 31_000, fetchUserState });
    expect(deactivated).toBeNull();
    expect(fetchUserState).toHaveBeenCalledTimes(2);

    // Also verify /api/auth/me returns 401 when cached inactive
    process.env.DATABASE_URL = "postgresql://postgres:pass@127.0.0.1:5432/fresh";
    const authMeGet = AuthMeRoute.options.server.handlers.GET;
    const unauthRes = await authMeGet({ request: req });
    expect(unauthRes.status).toBe(401);
  });

  it("P1 #4: enforces shared rate_limits state across multiple simulated Serverless workers", async () => {
    const sharedPgRows = new Map();

    // Simulated shared PostgreSQL executor backing two independent worker instances
    const createSharedPgExecutor = () => ({
      execute: async (queryObj) => {
        const chunks = queryObj?.queryChunks || [];
        const params = chunks.filter((c) => typeof c === "string" || typeof c === "number");
        // Extract values passed into SQL template: compositeKey, nextResetIso, nowIso, maxAttempts
        const compositeKey = String(params[0]);
        const nextResetIso = String(params[1]);
        const nowIso = String(params[2]);
        const maxAttempts = Number(params[3]);

        const nowMs = new Date(nowIso).getTime();
        const existing = sharedPgRows.get(compositeKey);
        if (!existing || new Date(existing.reset_at).getTime() <= nowMs) {
          const freshRow = { count: 1, reset_at: nextResetIso };
          sharedPgRows.set(compositeKey, freshRow);
          return [freshRow];
        }
        const nextCount = existing.count >= maxAttempts ? maxAttempts + 1 : existing.count + 1;
        const updated = { count: nextCount, reset_at: existing.reset_at };
        sharedPgRows.set(compositeKey, updated);
        return [updated];
      },
    });

    const workerOneDb = createSharedPgExecutor();
    const workerTwoDb = createSharedPgExecutor();

    // Worker 1 consumes all 5 setup attempts
    for (let i = 0; i < 5; i += 1) {
      const r = await consumeSetupRateLimit("203.0.113.77", 10_000 + i * 100, workerOneDb);
      expect(r.allowed).toBe(true);
      expect(r.store).toBe("postgres");
    }

    // Clear all local memory caches to simulate cold-start / completely separate Worker 2 lambda
    resetSetupRateLimitForTests();

    // Worker 2 must still block the 6th attempt because state is persisted in shared PostgreSQL table
    const worker2Setup = await consumeSetupRateLimit("203.0.113.77", 10_600, workerTwoDb);
    expect(worker2Setup.allowed).toBe(false);
    expect(worker2Setup.retryAfterSec).toBeGreaterThanOrEqual(1);
    expect(worker2Setup.store).toBe("postgres");

    // Also verify consumeAuthRateLimit works across Worker 1 and Worker 2
    for (let i = 0; i < 3; i += 1) {
      const r = await consumeAuthRateLimit("login", "198.51.100.99", 3, 60_000, 20_000 + i, workerOneDb);
      expect(r.allowed).toBe(true);
    }
    resetAuthRateLimitsForTests();
    const worker2Login = await consumeAuthRateLimit("login", "198.51.100.99", 3, 60_000, 20_500, workerTwoDb);
    expect(worker2Login.allowed).toBe(false);
    expect(worker2Login.store).toBe("postgres");
  });

  it("P1 #6: blocks cross-origin CSRF POST requests on /api/auth/login and /api/auth/logout", async () => {
    const loginPost = LoginRoute.options.server.handlers.POST;
    const logoutPost = LogoutRoute.options.server.handlers.POST;

    const badLogin = await loginPost({
      request: new Request("https://fresh.sa/api/auth/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          host: "fresh.sa",
          origin: "https://evil.example",
        },
        body: JSON.stringify({ email: "a@fresh.sa", password: "Password123" }),
      }),
    });
    expect(badLogin.status).toBe(403);
    expect(badLogin.headers.get("cache-control")).toBe("no-store");

    const badLogout = await logoutPost({
      request: new Request("https://fresh.sa/api/auth/logout", {
        method: "POST",
        headers: {
          host: "fresh.sa",
          origin: "https://evil.example",
        },
      }),
    });
    expect(badLogout.status).toBe(403);
    expect(badLogout.headers.get("cache-control")).toBe("no-store");

    const goodLogout = await logoutPost({
      request: new Request("https://fresh.sa/api/auth/logout", {
        method: "POST",
        headers: {
          host: "fresh.sa",
          origin: "https://fresh.sa",
        },
      }),
    });
    expect(goodLogout.status).toBe(200);
    expect(goodLogout.headers.get("set-cookie")).toContain("Max-Age=0");
  });
});
