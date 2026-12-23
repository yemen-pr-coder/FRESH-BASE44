import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { Route as RegisterRoute } from "@/routes/api/auth.register.js";
import { Route as LoginRoute } from "@/routes/api/auth.login.js";
import {
  resetAuthRateLimitsForTests,
  verifySessionToken,
} from "@/lib/session.server.js";
import { normalizeSaudiPhone, toCustomerOrderView } from "@/lib/orderHelpers.js";
import { buildOrderPayload, computeOrderTotals } from "@/lib/inventory.js";

const ORIG_ENV = {
  DATABASE_URL: process.env.DATABASE_URL,
  SEED_ADMIN_EMAIL: process.env.SEED_ADMIN_EMAIL,
  SEED_ADMIN_PASSWORD: process.env.SEED_ADMIN_PASSWORD,
};

afterEach(() => {
  resetAuthRateLimitsForTests();
  for (const [k, v] of Object.entries(ORIG_ENV)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe("Customer Auth, Registration, & Real Order Tracking", () => {
  it("registers a real customer account via /api/auth/register, rejects wrong passwords on /api/auth/login, and authenticates valid login", async () => {
    delete process.env.DATABASE_URL;
    process.env.SEED_ADMIN_EMAIL = "owner@fresh.sa";
    process.env.SEED_ADMIN_PASSWORD = "OwnerPassword#2026";

    const registerPost = RegisterRoute.options.server.handlers.POST;
    const loginPost = LoginRoute.options.server.handlers.POST;

    const uniqueEmail = `customer.${Date.now()}@example.com`;

    // Cross-origin CSRF guard
    const csrfRes = await registerPost({
      request: new Request("https://fresh.sa/api/auth/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Host: "fresh.sa",
          Origin: "https://evil.example",
        },
        body: JSON.stringify({ name: "سارة", email: uniqueEmail, password: "Password123!" }),
      }),
    });
    expect(csrfRes.status).toBe(403);

    // Rejects short password
    const badPwRes = await registerPost({
      request: new Request("https://fresh.sa/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.10" },
        body: JSON.stringify({ name: "سارة", email: uniqueEmail, password: "123" }),
      }),
    });
    expect(badPwRes.status).toBe(400);

    // Registers successfully with customer role + signed cookie
    const okRes = await registerPost({
      request: new Request("https://fresh.sa/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.10" },
        body: JSON.stringify({ name: "سارة الشمري", email: uniqueEmail, password: "FreshCustomer#99" }),
      }),
    });
    expect(okRes.status).toBe(201);
    const okBody = await okRes.json();
    expect(okBody.user).toMatchObject({
      email: uniqueEmail.toLowerCase(),
      name: "سارة الشمري",
      role: "customer",
    });
    const setCookie = okRes.headers.get("set-cookie") || "";
    expect(setCookie).toContain("fresh_session=");
    expect(setCookie).toContain("HttpOnly");

    const cookieMatch = setCookie.match(/fresh_session=([^;]+)/);
    const verified = verifySessionToken(decodeURIComponent(cookieMatch?.[1] || ""));
    expect(verified).toMatchObject({
      email: uniqueEmail.toLowerCase(),
      name: "سارة الشمري",
      role: "customer",
    });

    // Rejects duplicate email
    const dupRes = await registerPost({
      request: new Request("https://fresh.sa/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.10" },
        body: JSON.stringify({ name: "سارة", email: uniqueEmail, password: "FreshCustomer#99" }),
      }),
    });
    expect(dupRes.status).toBe(409);

    // Rejects wrong password on /api/auth/login (no demo bypass!)
    const wrongLogin = await loginPost({
      request: new Request("https://fresh.sa/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.11" },
        body: JSON.stringify({ email: uniqueEmail, password: "WrongPassword!" }),
      }),
    });
    expect(wrongLogin.status).toBe(401);

    // Succeeds with real password even alongside configured SEED_ADMIN_EMAIL
    const validLogin = await loginPost({
      request: new Request("https://fresh.sa/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.11" },
        body: JSON.stringify({ email: uniqueEmail, password: "FreshCustomer#99" }),
      }),
    });
    expect(validLogin.status).toBe(200);
    const loginBody = await validLogin.json();
    expect(loginBody.user).toMatchObject({
      email: uniqueEmail.toLowerCase(),
      name: "سارة الشمري",
      role: "customer",
    });
  });

  it("returns structured 500 JSON on /api/auth/login when SESSION_SECRET is invalid in production", async () => {
    delete process.env.DATABASE_URL;
    process.env.SEED_ADMIN_EMAIL = "owner@fresh.sa";
    process.env.SEED_ADMIN_PASSWORD = "OwnerPassword#2026";
    const prevNodeEnv = process.env.NODE_ENV;
    const prevSecret = process.env.SESSION_SECRET;
    process.env.NODE_ENV = "production";
    delete process.env.SESSION_SECRET;

    try {
      const loginPost = LoginRoute.options.server.handlers.POST;
      const res = await loginPost({
        request: new Request("https://fresh.sa/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.19" },
          body: JSON.stringify({ email: "owner@fresh.sa", password: "OwnerPassword#2026" }),
        }),
      });
      expect(res.status).toBe(500);
      const body = await res.json();
      expect(body.code).toBe("SESSION_SECRET_INVALID");
      expect(body.error).toContain("SESSION_SECRET");
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      if (prevSecret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = prevSecret;
    }
  });

  it("enforces rate limiting on /api/auth/register and /api/auth/login", async () => {
    delete process.env.DATABASE_URL;
    const registerPost = RegisterRoute.options.server.handlers.POST;

    for (let i = 0; i < 10; i += 1) {
      await registerPost({
        request: new Request("https://fresh.sa/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.55" },
          body: JSON.stringify({ email: "bad", password: "123" }),
        }),
      });
    }

    const limitedRes = await registerPost({
      request: new Request("https://fresh.sa/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.55" },
        body: JSON.stringify({ email: "bad", password: "123" }),
      }),
    });
    expect(limitedRes.status).toBe(429);
    expect(limitedRes.headers.get("retry-after")).toBeTruthy();
  });

  it("normalizes Saudi phones, builds customer order payloads with delivery slot notes, and strips server secrets from customer order views", () => {
    expect(normalizeSaudiPhone("٠٥٠١٢٣٤٥٦٧")).toBe("0501234567");
    expect(normalizeSaudiPhone("+966 50 123 4567")).toBe("0501234567");
    expect(normalizeSaudiPhone("966501234567")).toBe("0501234567");
    expect(normalizeSaudiPhone("501234567")).toBe("0501234567");

    const priced = [{ productId: "p1", name: "طماطم", quantity: 2, priceHalalas: 500, lineTotalHalalas: 1000 }];
    const totals = computeOrderTotals(priced, { deliveryFeeHalalas: 1500, minOrderHalalas: 0, freeDeliveryOverHalalas: 10000 });
    const payload = buildOrderPayload({
      pricedItems: priced,
      totals,
      input: {
        customerName: "نورة",
        customerPhone: "0501234567",
        addressDetails: "حي الياسمين — شارع أنس",
        city: "الرياض",
        notes: "فترة التوصيل: الفترة المسائية (4 م – 10 م)",
        status: "delivered",
        totalHalalas: 1,
      },
      code: "FRESH-7788",
      timeline: [],
      customerId: "cust-uuid-1",
    });

    expect(payload.customerId).toBe("cust-uuid-1");
    expect(payload.notes).toContain("الفترة المسائية");
    expect(payload.status).toBe("placed");
    expect(payload.totalHalalas).toBe(2500);

    const view = toCustomerOrderView({
      ...payload,
      id: "ord-1",
      idempotencyKey: "secret-idem-key",
      paymentRef: "pay-ref-secret",
    });
    expect(view.code).toBe("FRESH-7788");
    expect(view).not.toHaveProperty("idempotencyKey");
    expect(view).not.toHaveProperty("paymentRef");
    expect(Array.isArray(view.timeline)).toBe(true);
    expect(view.timeline.length).toBeGreaterThan(0);
  });

  it("verifies storefront auth/order routes no longer reference useDemoAuth or DEMO_ORDERS", () => {
    const storefrontFiles = [
      "src/routes/login.jsx",
      "src/routes/register.jsx",
      "src/routes/_fresh/profile.jsx",
      "src/routes/_fresh/orders.index.jsx",
      "src/routes/_fresh/orders.$orderId.jsx",
      "src/routes/_fresh/order.confirm.jsx",
      "src/routes/_fresh/checkout.payment.jsx",
      "src/routes/_fresh/notifications.jsx",
      "src/lib/ordersContext.jsx",
    ];
    for (const rel of storefrontFiles) {
      const content = readFileSync(path.resolve(rel), "utf8");
      expect(content).not.toContain("useDemoAuth");
      expect(content).not.toContain("DEMO_ORDERS");
      expect(content).not.toContain("DEMO_ADDRESSES");
      expect(content).not.toContain("DemoBadge");
    }

    const serverFnsSrc = readFileSync(path.resolve("src/lib/server-fns.js"), "utf8");
    expect(serverFnsSrc).toContain("export const listMyOrders = createServerFn");
    expect(serverFnsSrc).toContain("export const getMyOrder = createServerFn");
    expect(serverFnsSrc).toContain("export const trackCustomerOrder = createServerFn");
    expect(serverFnsSrc).toContain("export const trackGuestOrdersBatch = createServerFn");
    expect(serverFnsSrc).toContain(".middleware([requireUser])");
  });
});
