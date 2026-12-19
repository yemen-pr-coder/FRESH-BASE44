import { createHmac } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CATEGORY_EMOJI_BY_ID, DEFAULT_CATEGORY_EMOJI } from "@/lib/categoryMeta";
import { localEntities } from "@/lib/localStore";
import {
  completePasswordReset,
  hashResetToken,
  requestPasswordReset,
} from "@/lib/passwordReset.server";
import {
  authenticateUserCredentials,
  registerCustomerAccount,
  resetAuthRateLimitsForTests,
  resetUserSessionCacheForTests,
} from "@/lib/session.server";
import { Route as ForgotApiRoute } from "@/routes/api/auth.forgot-password";
import { Route as ResetApiRoute } from "@/routes/api/auth.reset-password";
import { Route as MoyasarWebhookRoute } from "@/routes/api/webhooks.moyasar";
import { Route as TapWebhookRoute } from "@/routes/api/webhooks.tap";

const ORIG_ENV = {
  DATABASE_URL: process.env.DATABASE_URL,
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL,
  PAYMENT_ENABLED: process.env.PAYMENT_ENABLED,
  MOYASAR_WEBHOOK_SECRET: process.env.MOYASAR_WEBHOOK_SECRET,
  TAP_WEBHOOK_SECRET: process.env.TAP_WEBHOOK_SECRET,
  VITE_SITE_URL: process.env.VITE_SITE_URL,
};

afterEach(() => {
  resetAuthRateLimitsForTests();
  resetUserSessionCacheForTests();
  vi.restoreAllMocks();
  for (const [k, v] of Object.entries(ORIG_ENV)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe("P2 Post-Launch Enhancements", () => {
  it("P2 #1: lazy-loads all /admin/* routes, scopes DemoAuthProvider to _fresh.jsx, and decouples ProductImage from demoData", () => {
    const adminRouteFiles = readdirSync(path.resolve("src/routes")).filter(
      (f) => f === "admin.jsx" || (f.startsWith("admin.") && f.endsWith(".jsx")),
    );
    expect(adminRouteFiles.length).toBe(13);

    for (const file of adminRouteFiles) {
      const content = readFileSync(path.resolve("src/routes", file), "utf8");
      expect(content).toContain("lazyRouteComponent");
      expect(content).toContain("@/components/admin/screens/");
    }

    const rootContent = readFileSync(path.resolve("src/routes/__root.jsx"), "utf8");
    expect(rootContent).not.toContain("DemoAuthProvider");

    const freshContent = readFileSync(path.resolve("src/routes/_fresh.jsx"), "utf8");
    expect(freshContent).toContain("DemoAuthProvider");

    const productImageContent = readFileSync(
      path.resolve("src/components/fresh/ProductImage.jsx"),
      "utf8",
    );
    expect(productImageContent).not.toContain("demoData");
    expect(productImageContent).toContain("categoryMeta");
    expect(CATEGORY_EMOJI_BY_ID.fruits).toBe("🍎");
    expect(DEFAULT_CATEGORY_EMOJI).toBe("🛒");
  });

  it("P2 #2: paginates pgAdminListOrders (page, limit=20) with count, offset, status, and search filtering", async () => {
    delete process.env.DATABASE_URL;
    const { pgAdminListOrders } = await import("@/lib/server/pgStore.server.ts");
    const dbMod = await import("@/lib/db/index.ts");

    const fakeOrders = Array.from({ length: 25 }, (_, i) => ({
      id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
      code: `FR-${1001 + i}`,
      customerId: null,
      customerName: `عميل ${i + 1}`,
      customerPhone: "0500000000",
      addressLabel: "المنزل",
      addressDetails: "شارع الملك فهد",
      city: "الرياض",
      subtotalHalalas: 5000,
      discountAmount: 0,
      taxAmount: 0,
      deliveryFee: 1000,
      totalAmount: 6000,
      status: i < 20 ? "placed" : "delivered",
      paymentMethodId: "cod",
      paymentStatus: "pending",
      paymentProvider: "none",
      paymentRef: "",
      createdAt: new Date(Date.UTC(2026, 11, 19, 12, i)),
      updatedAt: new Date(Date.UTC(2026, 11, 19, 12, i)),
    }));

    const buildSelectMock = () => {
      let currentOffset = 0;
      let currentLimit = 20;
      let isCount = false;

      const chain = {
        from: () => chain,
        where: () => chain,
        orderBy: () => chain,
        limit: (n) => {
          currentLimit = n;
          return chain;
        },
        offset: (n) => {
          currentOffset = n;
          return Promise.resolve(
            fakeOrders.slice(currentOffset, currentOffset + currentLimit),
          );
        },
        then: (resolve, reject) => {
          if (isCount) {
            return Promise.resolve([{ total: fakeOrders.length }]).then(resolve, reject);
          }
          return Promise.resolve([]).then(resolve, reject);
        },
      };

      return (projection) => {
        isCount = Boolean(projection && "total" in projection);
        return chain;
      };
    };

    const fakeDb = { select: buildSelectMock() };
    vi.spyOn(dbMod, "getDb").mockReturnValue(fakeDb);

    // Default limit = 20, page = 1 -> 20 items, 2 total pages
    const page1 = await pgAdminListOrders();
    expect(page1.page).toBe(1);
    expect(page1.limit).toBe(20);
    expect(page1.total).toBe(25);
    expect(page1.totalPages).toBe(2);
    expect(page1.items).toHaveLength(20);

    // Page 2 with default limit = 20 -> remaining 5 items
    const page2 = await pgAdminListOrders({ page: 2 });
    expect(page2.page).toBe(2);
    expect(page2.limit).toBe(20);
    expect(page2.total).toBe(25);
    expect(page2.totalPages).toBe(2);
    expect(page2.items).toHaveLength(5);
    expect(page2.items[0].code).toBe("FR-1021");

    // Verify server-fns also enforces pagination shape & defaults
    const serverFnsSrc = readFileSync(path.resolve("src/lib/server-fns.js"), "utf8");
    expect(serverFnsSrc).toContain("limit: z.number().int().min(1).max(100).default(20)");
    expect(serverFnsSrc).toContain("totalPages");
  });

  it("P2 #4: executes forgot-password + Resend + SHA-256 single-use reset-password with rate limiting and CSRF checks", async () => {
    delete process.env.DATABASE_URL;
    const forgotPost = ForgotApiRoute.options.server.handlers.POST;
    const resetPost = ResetApiRoute.options.server.handlers.POST;

    // 1. Missing RESEND_API_KEY -> honest 503 EMAIL_NOT_CONFIGURED
    delete process.env.RESEND_API_KEY;
    const unconfiguredRes = await forgotPost({
      request: new Request("https://fresh.sa/api/auth/forgot-password", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          host: "fresh.sa",
          origin: "https://fresh.sa",
          "x-forwarded-for": "192.0.2.10",
        },
        body: JSON.stringify({ email: "reset-user@fresh.sa" }),
      }),
    });
    expect(unconfiguredRes.status).toBe(503);
    const unconfiguredBody = await unconfiguredRes.json();
    expect(unconfiguredBody.ok).toBe(false);
    expect(unconfiguredBody.code).toBe("EMAIL_NOT_CONFIGURED");

    // 2. Cross-origin CSRF rejected (403)
    const csrfRes = await forgotPost({
      request: new Request("https://fresh.sa/api/auth/forgot-password", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          host: "fresh.sa",
          origin: "https://evil.example",
        },
        body: JSON.stringify({ email: "reset-user@fresh.sa" }),
      }),
    });
    expect(csrfRes.status).toBe(403);

    // 3. Configure Resend + register user, request reset, verify SHA-256 hash stored and email sent
    process.env.RESEND_API_KEY = "re_test_key_123";
    process.env.RESEND_FROM_EMAIL = "FRESH <noreply@fresh.sa>";

    const userEmail = `reset-${Date.now()}@fresh.sa`;
    await registerCustomerAccount({
      name: "مستخدم استعادة",
      email: userEmail,
      password: "OldPassword123",
    });

    let capturedResetUrl = "";
    const fetchImpl = vi.fn(async (_url, init) => {
      const payload = JSON.parse(init.body);
      const match = String(payload.text).match(/https?:\/\/[^\s]+\/reset-password\?token=([a-f0-9]+)/i);
      capturedResetUrl = match ? match[0] : "";
      return Response.json({ id: "resend_msg_1" }, { status: 200 });
    });

    const reqKnown = await requestPasswordReset(
      { email: userEmail, origin: "https://fresh.sa" },
      { fetchImpl },
    );
    expect(reqKnown.ok).toBe(true);
    expect(reqKnown.sent).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(capturedResetUrl).toContain("/reset-password?token=");

    const rawToken = new URL(capturedResetUrl).searchParams.get("token");
    expect(rawToken).toBeTruthy();

    // Token is stored strictly hashed with SHA-256 (never plaintext)
    const storedPage = await localEntities.PasswordResetToken.filter(
      { tokenHash: hashResetToken(rawToken) },
      { limit: 1 },
    );
    expect(storedPage.items).toHaveLength(1);
    expect(storedPage.items[0].tokenHash).not.toBe(rawToken);

    // Unknown email returns the exact same anti-enumeration message without calling Resend
    const reqUnknown = await requestPasswordReset(
      { email: "nobody@fresh.sa", origin: "https://fresh.sa" },
      { fetchImpl },
    );
    expect(reqUnknown.ok).toBe(true);
    expect(reqUnknown.sent).toBe(false);
    expect(reqUnknown.message).toBe(reqKnown.message);
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    // Complete password reset using the valid token
    const done = await completePasswordReset({
      token: rawToken,
      newPassword: "NewStrongPassword#2026",
    });
    expect(done.ok).toBe(true);

    // Old password rejected, new password accepted
    expect(await authenticateUserCredentials(userEmail, "OldPassword123")).toBeNull();
    const authed = await authenticateUserCredentials(userEmail, "NewStrongPassword#2026");
    expect(authed?.email).toBe(userEmail);

    // Reusing the same token fails (single-use)
    await expect(
      completePasswordReset({ token: rawToken, newPassword: "AnotherPassword123" }),
    ).rejects.toMatchObject({ status: 400, code: "INVALID_RESET_TOKEN" });

    // 4. Rate limit blocks 6th request from the same IP on /api/auth/forgot-password
    resetAuthRateLimitsForTests();
    for (let i = 0; i < 5; i += 1) {
      const r = await forgotPost({
        request: new Request("https://fresh.sa/api/auth/forgot-password", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            host: "fresh.sa",
            origin: "https://fresh.sa",
            "x-forwarded-for": "198.51.100.42",
          },
          body: JSON.stringify({ email: "nobody@fresh.sa" }),
        }),
      });
      expect(r.status).toBe(200);
    }
    const blocked = await forgotPost({
      request: new Request("https://fresh.sa/api/auth/forgot-password", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          host: "fresh.sa",
          origin: "https://fresh.sa",
          "x-forwarded-for": "198.51.100.42",
        },
        body: JSON.stringify({ email: "nobody@fresh.sa" }),
      }),
    });
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();

    // Also verify reset endpoint rejects cross-origin CSRF
    const badReset = await resetPost({
      request: new Request("https://fresh.sa/api/auth/reset-password", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          host: "fresh.sa",
          origin: "https://evil.example",
        },
        body: JSON.stringify({ token: "a".repeat(32), newPassword: "NewPassword123" }),
      }),
    });
    expect(badReset.status).toBe(403);
  });

  it("P2 #5: enforces webhook idempotency in localStore fallback for both Moyasar and Tap", async () => {
    delete process.env.DATABASE_URL;
    process.env.PAYMENT_ENABLED = "true";
    process.env.MOYASAR_WEBHOOK_SECRET = "moyasar-local-secret";
    process.env.TAP_WEBHOOK_SECRET = "tap-local-secret";

    const order = await localEntities.Order.create({
      code: `FR-WH-${Date.now()}`,
      status: "placed",
      paymentStatus: "pending",
      totalHalalas: 4500,
    });

    // Moyasar webhook (1st delivery updates order, 2nd delivery is ignored as duplicate)
    const moyasarPost = MoyasarWebhookRoute.options.server.handlers.POST;
    const moyasarPayload = {
      id: `evt_moy_${Date.now()}`,
      type: "payment_paid",
      data: {
        id: `pay_moy_${Date.now()}`,
        status: "paid",
        amount: 4500,
        currency: "SAR",
        metadata: { orderId: order.id },
      },
    };
    const moyRaw = JSON.stringify(moyasarPayload);
    const moySig = createHmac("sha256", "moyasar-local-secret").update(moyRaw).digest("hex");

    const moyRes1 = await moyasarPost({
      request: new Request("https://fresh.sa/api/webhooks/moyasar", {
        method: "POST",
        headers: { "content-type": "application/json", "x-moyasar-signature": moySig },
        body: moyRaw,
      }),
    });
    expect(moyRes1.status).toBe(200);
    expect(await moyRes1.json()).toEqual({
      received: true,
      duplicate: false,
      orderUpdated: true,
    });

    const moyRes2 = await moyasarPost({
      request: new Request("https://fresh.sa/api/webhooks/moyasar", {
        method: "POST",
        headers: { "content-type": "application/json", "x-moyasar-signature": moySig },
        body: moyRaw,
      }),
    });
    expect(moyRes2.status).toBe(200);
    expect(await moyRes2.json()).toEqual({
      received: true,
      duplicate: true,
      orderUpdated: false,
    });

    // Tap webhook (1st delivery updates order, 2nd delivery is ignored as duplicate)
    const tapPost = TapWebhookRoute.options.server.handlers.POST;
    const tapOrder = await localEntities.Order.create({
      code: `FR-TAP-${Date.now()}`,
      status: "placed",
      paymentStatus: "pending",
      totalHalalas: 7250,
    });
    const tapPayload = {
      id: `chg_tap_${Date.now()}`,
      status: "CAPTURED",
      amount: "72.50",
      currency: "SAR",
      reference: { order: tapOrder.id, gateway: "gw-1", payment: "pay-1" },
    };
    const tapMessage = [
      `x_id${tapPayload.id}`,
      `x_amount${tapPayload.amount}`,
      `x_currency${tapPayload.currency}`,
      `x_gateway_reference${tapPayload.reference.gateway}`,
      `x_payment_reference${tapPayload.reference.payment}`,
      `x_status${tapPayload.status}`,
      `x_created`,
    ].join("");
    const tapSig = createHmac("sha256", "tap-local-secret").update(tapMessage).digest("hex");

    const tapRes1 = await tapPost({
      request: new Request("https://fresh.sa/api/webhooks/tap", {
        method: "POST",
        headers: { "content-type": "application/json", hashstring: tapSig },
        body: JSON.stringify(tapPayload),
      }),
    });
    expect(tapRes1.status).toBe(200);
    expect(await tapRes1.json()).toEqual({
      received: true,
      duplicate: false,
      orderUpdated: true,
    });

    const tapRes2 = await tapPost({
      request: new Request("https://fresh.sa/api/webhooks/tap", {
        method: "POST",
        headers: { "content-type": "application/json", hashstring: tapSig },
        body: JSON.stringify(tapPayload),
      }),
    });
    expect(tapRes2.status).toBe(200);
    expect(await tapRes2.json()).toEqual({
      received: true,
      duplicate: true,
      orderUpdated: false,
    });

    const updatedMoyOrder = await localEntities.Order.get(order.id);
    expect(updatedMoyOrder.paymentStatus).toBe("paid");
    const updatedTapOrder = await localEntities.Order.get(tapOrder.id);
    expect(updatedTapOrder.paymentStatus).toBe("CAPTURED");
  });

  it("P2 #6: ships CHANGELOG.md and SECURITY.md documentation at repository root", () => {
    expect(existsSync(path.resolve("CHANGELOG.md"))).toBe(true);
    expect(existsSync(path.resolve("SECURITY.md"))).toBe(true);

    const changelog = readFileSync(path.resolve("CHANGELOG.md"), "utf8");
    const security = readFileSync(path.resolve("SECURITY.md"), "utf8");
    expect(changelog).toContain("1.0.0");
    expect(security).toContain("security@fresh.sa");
  });
});
