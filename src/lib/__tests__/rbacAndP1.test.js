import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ADMIN_ROLES,
  ALL_PERMISSIONS,
  ALL_ROLES,
  ENTERPRISE_ADMIN_ROLES,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  canAccessAdmin,
  hasAnyPermission,
  hasPermission,
  isSuperAdminRole,
  normalizeRole,
} from "@/lib/rbac";
import {
  getPaymentGatewayStatus,
  initiateGatewayPayment,
  isPaymentEnabled,
  verifyMoyasarWebhook,
  verifyTapWebhook,
} from "@/lib/payments/gateway.server";
import { detectImageSignature } from "@/lib/mediaStore.server";

const ORIG_ENV = {
  PAYMENT_ENABLED: process.env.PAYMENT_ENABLED,
  PAYMENT_PROVIDER: process.env.PAYMENT_PROVIDER,
  MOYASAR_WEBHOOK_SECRET: process.env.MOYASAR_WEBHOOK_SECRET,
  TAP_WEBHOOK_SECRET: process.env.TAP_WEBHOOK_SECRET,
};

afterEach(() => {
  for (const [k, v] of Object.entries(ORIG_ENV)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe("Granular RBAC matrix (Enterprise + Legacy Compatibility)", () => {
  it("exposes all enterprise and legacy admin roles plus all 12 granular permissions", () => {
    for (const role of [
      "system_admin",
      "owner",
      "sales",
      "warehouse",
      "purchasing",
      "accountant",
      "delivery_supervisor",
      "driver",
      "admin",
      "manager",
      "staff",
      "viewer",
    ]) {
      expect(ADMIN_ROLES).toContain(role);
      expect(ALL_ROLES).toContain(role);
    }
    expect(ENTERPRISE_ADMIN_ROLES).toHaveLength(8);
    expect(ALL_ROLES).toContain("customer");
    expect(ALL_PERMISSIONS).toHaveLength(12);
  });

  it("grants system_admin, owner, and admin full permissions", () => {
    for (const role of ["system_admin", "owner", "admin"]) {
      const user = { id: `u-${role}`, role };
      expect(canAccessAdmin(user)).toBe(true);
      expect(isSuperAdminRole(role)).toBe(true);
      for (const perm of ALL_PERMISSIONS) {
        expect(hasPermission(user, perm)).toBe(true);
      }
    }
  });

  it("enforces least-privilege separation across warehouse, purchasing, sales, accountant, delivery_supervisor, and driver", () => {
    const warehouse = { id: "u-wh", role: "warehouse" };
    expect(hasPermission(warehouse, PERMISSIONS.INVENTORY_MANAGE)).toBe(true);
    expect(hasPermission(warehouse, PERMISSIONS.ORDERS_MANAGE)).toBe(true);
    expect(hasPermission(warehouse, PERMISSIONS.USERS_MANAGE)).toBe(false);
    expect(hasPermission(warehouse, PERMISSIONS.SETTINGS_EDIT)).toBe(false);

    const purchasing = { id: "u-pur", role: "purchasing" };
    expect(hasPermission(purchasing, PERMISSIONS.PURCHASING_MANAGE)).toBe(true);
    expect(hasPermission(purchasing, PERMISSIONS.PRODUCTS_CREATE)).toBe(true);
    expect(hasPermission(purchasing, PERMISSIONS.ORDERS_MANAGE)).toBe(false);
    expect(hasPermission(purchasing, PERMISSIONS.USERS_MANAGE)).toBe(false);

    const accountant = { id: "u-acc", role: "accountant" };
    expect(hasPermission(accountant, PERMISSIONS.ORDERS_VIEW)).toBe(true);
    expect(hasPermission(accountant, PERMISSIONS.FINANCE_VIEW)).toBe(true);
    expect(hasPermission(accountant, PERMISSIONS.AUDIT_VIEW)).toBe(true);
    expect(hasPermission(accountant, PERMISSIONS.PRODUCTS_EDIT)).toBe(false);
    expect(hasPermission(accountant, PERMISSIONS.ORDERS_MANAGE)).toBe(false);

    const driver = { id: "u-drv", role: "driver" };
    expect(hasPermission(driver, PERMISSIONS.ORDERS_VIEW)).toBe(true);
    expect(hasPermission(driver, PERMISSIONS.DELIVERY_MANAGE)).toBe(true);
    expect(hasPermission(driver, PERMISSIONS.PRODUCTS_DELETE)).toBe(false);
    expect(hasPermission(driver, PERMISSIONS.SETTINGS_EDIT)).toBe(false);

    const sales = { id: "u-sls", role: "sales" };
    expect(hasPermission(sales, PERMISSIONS.PRODUCTS_EDIT)).toBe(true);
    expect(hasPermission(sales, PERMISSIONS.ORDERS_MANAGE)).toBe(true);
    expect(hasPermission(sales, PERMISSIONS.USERS_MANAGE)).toBe(false);

    const supervisor = { id: "u-sup", role: "delivery_supervisor" };
    expect(hasPermission(supervisor, PERMISSIONS.DELIVERY_MANAGE)).toBe(true);
    expect(hasPermission(supervisor, PERMISSIONS.ORDERS_MANAGE)).toBe(true);
    expect(hasPermission(supervisor, PERMISSIONS.PRODUCTS_DELETE)).toBe(false);
  });

  it("preserves legacy manager, staff, and viewer permission boundaries", () => {
    const manager = { id: "u2", role: "manager" };
    expect(canAccessAdmin(manager)).toBe(true);
    expect(hasPermission(manager, PERMISSIONS.PRODUCTS_CREATE)).toBe(true);
    expect(hasPermission(manager, PERMISSIONS.SETTINGS_EDIT)).toBe(true);
    expect(hasPermission(manager, PERMISSIONS.USERS_MANAGE)).toBe(false);

    const staff = { id: "u3", role: "staff" };
    expect(hasPermission(staff, PERMISSIONS.PRODUCTS_EDIT)).toBe(true);
    expect(hasPermission(staff, PERMISSIONS.ORDERS_MANAGE)).toBe(true);
    expect(hasPermission(staff, PERMISSIONS.PRODUCTS_DELETE)).toBe(false);

    const viewer = { id: "u4", role: "viewer" };
    expect(ROLE_PERMISSIONS.viewer).toEqual([PERMISSIONS.ORDERS_VIEW]);
    expect(hasPermission(viewer, PERMISSIONS.ORDERS_VIEW)).toBe(true);
    expect(hasPermission(viewer, PERMISSIONS.ORDERS_MANAGE)).toBe(false);
    expect(hasAnyPermission(viewer, [PERMISSIONS.PRODUCTS_CREATE, PERMISSIONS.ORDERS_VIEW])).toBe(true);
  });

  it("denies admin access and permissions to customers, unknown roles, and null users", () => {
    for (const user of [{ id: "c1", role: "customer" }, { id: "x1", role: "superuser" }, null, undefined]) {
      expect(canAccessAdmin(user)).toBe(false);
      for (const perm of ALL_PERMISSIONS) {
        expect(hasPermission(user, perm)).toBe(false);
      }
    }
    expect(normalizeRole("SYSTEM_ADMIN")).toBe("system_admin");
    expect(normalizeRole("ADMIN")).toBe("admin");
    expect(normalizeRole("unknown-role")).toBe("customer");
  });
});

describe("Payment gateway KYC/KYB gating and webhook verification", () => {
  it("keeps online payments disabled by default until PAYMENT_ENABLED=true", async () => {
    delete process.env.PAYMENT_ENABLED;
    expect(isPaymentEnabled()).toBe(false);

    const status = getPaymentGatewayStatus();
    expect(status.enabled).toBe(false);
    expect(status.kycRequired).toBe(true);
    expect(status.comingSoonPath).toBe("/payments-soon");

    await expect(
      initiateGatewayPayment({
        orderId: "ord-1",
        amountHalalas: 4500,
        description: "طلب طازج",
        callbackUrl: "https://fresh.sa/order/confirm",
      }),
    ).rejects.toMatchObject({ status: 503, code: "PAYMENT_DISABLED_KYC" });
  });

  it("verifies Moyasar HMAC-SHA256 webhooks and rejects invalid or unconfigured secrets", () => {
    const rawBody = JSON.stringify({ id: "pay_123", status: "paid" });
    delete process.env.MOYASAR_WEBHOOK_SECRET;
    expect(verifyMoyasarWebhook({ rawBody, signatureHeader: "anything" })).toBe(false);

    process.env.MOYASAR_WEBHOOK_SECRET = "moyasar-test-secret-32-chars";
    const validSig = createHmac("sha256", process.env.MOYASAR_WEBHOOK_SECRET)
      .update(rawBody)
      .digest("hex");

    expect(verifyMoyasarWebhook({ rawBody, signatureHeader: validSig })).toBe(true);
    expect(verifyMoyasarWebhook({ rawBody, signatureHeader: "0".repeat(validSig.length) })).toBe(false);
  });

  it("verifies Tap v2 hashstring HMAC-SHA256 webhooks fail-closed", () => {
    const payload = {
      id: "chg_test_1",
      amount: 45,
      currency: "SAR",
      reference: { gateway: "gw_1", payment: "pay_1" },
      status: "CAPTURED",
      transaction: { created: "1700000000000" },
    };

    delete process.env.TAP_WEBHOOK_SECRET;
    expect(verifyTapWebhook({ payload, hashHeader: "abc" })).toBe(false);

    process.env.TAP_WEBHOOK_SECRET = "tap-secret-key-test";
    const baseString =
      `x_id${payload.id}` +
      `x_amount${payload.amount}` +
      `x_currency${payload.currency}` +
      `x_gateway_reference${payload.reference.gateway}` +
      `x_payment_reference${payload.reference.payment}` +
      `x_status${payload.status}` +
      `x_created${payload.transaction.created}`;
    const expectedHash = createHmac("sha256", process.env.TAP_WEBHOOK_SECRET)
      .update(baseString)
      .digest("hex");

    expect(verifyTapWebhook({ payload, hashHeader: expectedHash })).toBe(true);
    expect(verifyTapWebhook({ payload, hashHeader: "badhash" })).toBe(false);
  });
});

describe("Image upload magic-byte verification and homepage LCP readiness", () => {
  it("accepts valid WebP, AVIF, PNG, JPEG signatures and rejects non-image payloads", () => {
    const webp = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
    const avif = Uint8Array.from([0, 0, 0, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66]);
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const fakeSvg = new TextEncoder().encode("<svg onload=alert(1)></svg>");

    expect(detectImageSignature(webp)).toEqual({ ext: "webp", contentType: "image/webp" });
    expect(detectImageSignature(avif)).toEqual({ ext: "avif", contentType: "image/avif" });
    expect(detectImageSignature(png)).toEqual({ ext: "png", contentType: "image/png" });
    expect(detectImageSignature(jpeg)).toEqual({ ext: "jpg", contentType: "image/jpeg" });
    expect(detectImageSignature(fakeSvg)).toBeNull();
  });

  it("ensures homepage hero and above-the-fold product cards are not lazy-loaded for LCP", () => {
    const heroSrc = readFileSync(path.resolve("src/components/fresh/HomeHero.jsx"), "utf8");
    const homeSrc = readFileSync(path.resolve("src/routes/_fresh/index.jsx"), "utf8");
    const gridSrc = readFileSync(path.resolve("src/components/fresh/ProductGrid.jsx"), "utf8");

    expect(heroSrc).toContain('loading="eager"');
    expect(heroSrc).toContain('fetchPriority="high"');
    expect(homeSrc).toContain("eagerCount={4}");
    expect(gridSrc).toContain("eager={idx < eagerCount}");
  });

  it("confirms @base44/vite-plugin and base44:document are completely removed from config and root", () => {
    const viteSrc = readFileSync(path.resolve("vite.config.js"), "utf8");
    const pkgSrc = readFileSync(path.resolve("package.json"), "utf8");
    const rootSrc = readFileSync(path.resolve("src/routes/__root.jsx"), "utf8");

    expect(viteSrc).not.toContain("@base44/vite-plugin");
    expect(viteSrc).not.toContain("base44(");
    expect(pkgSrc).not.toContain("@base44/vite-plugin");
    expect(rootSrc).not.toContain("base44:document");
  });
});

describe("Supabase Storage configuration, URL/path handling & orphan cleanup", () => {
  const storageKeys = [
    "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_STORAGE_BUCKET",
  ];

  afterEach(() => {
    for (const k of storageKeys) delete process.env[k];
    vi.restoreAllMocks();
  });

  it("reports not_configured when Supabase Storage env vars are unset and rejects unsafe paths", async () => {
    const {
      assertSafeStoragePath,
      getSupabaseStorageStatus,
      isSupabaseStorageConfigured,
    } = await import("@/lib/supabaseStorage.server");

    for (const k of storageKeys) delete process.env[k];
    expect(isSupabaseStorageConfigured()).toBe(false);
    expect(getSupabaseStorageStatus()).toMatchObject({
      provider: "not_configured",
      configured: false,
    });

    expect(() => assertSafeStoragePath("../secret.webp")).toThrow();
    expect(() => assertSafeStoragePath("/etc/passwd")).toThrow();
    expect(() => assertSafeStoragePath("products\\evil.webp")).toThrow();
    expect(assertSafeStoragePath("products/abc-123.webp")).toBe("products/abc-123.webp");
  });

  it("uploads product images to Supabase Storage and cleans up orphan managed media via DELETE", async () => {
    process.env.SUPABASE_URL = "https://itmaktnwjgrqekokcjjt.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-test-key";
    process.env.SUPABASE_STORAGE_BUCKET = "products";

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ Key: "products/mock.webp" }), { status: 200 }));

    const { saveUploadedProductImage, deleteMediaByUrls } = await import("@/lib/mediaStore.server");
    const { extractSupabasePathFromUrl } = await import("@/lib/supabaseStorage.server");
    const webp = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
    const saved = await saveUploadedProductImage(webp, "apple.webp", "image/webp");

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = fetchSpy.mock.calls[0];
    expect(String(calledUrl)).toMatch(
      /^https:\/\/itmaktnwjgrqekokcjjt\.supabase\.co\/storage\/v1\/object\/products\/[a-f0-9-]+\.webp$/,
    );
    expect(init.method).toBe("POST");
    expect(saved.storage).toBe("supabase-storage");
    expect(saved.path).toMatch(/^[a-f0-9-]+\.webp$/);
    expect(saved.publicUrl).toBe(
      `https://itmaktnwjgrqekokcjjt.supabase.co/storage/v1/object/public/products/${saved.path}`,
    );

    expect(extractSupabasePathFromUrl(saved.path)).toBe(saved.path);
    expect(extractSupabasePathFromUrl(saved.publicUrl)).toBe(saved.path);
    expect(extractSupabasePathFromUrl(`/api/media/${saved.path}`)).toBe(saved.path);
    expect(extractSupabasePathFromUrl("https://evil.example.com/products/x.webp")).toBeNull();

    await deleteMediaByUrls([saved.path, "https://evil.example.com/products/x.webp"]);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    const [deleteUrl, deleteInit] = fetchSpy.mock.calls[1];
    expect(String(deleteUrl)).toBe(String(calledUrl));
    expect(deleteInit.method).toBe("DELETE");
  });
});
