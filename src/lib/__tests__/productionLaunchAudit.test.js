import { createHmac } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_STORE_SETTINGS,
  ORDER_STATUSES,
  isTerminalStatus,
  isValidStatusTransition,
} from "@/lib/adminValidation";
import { canRestoreStock, computeOrderTotals, validateAndPriceItems } from "@/lib/inventory";
import { localEntities, recordLocalPaymentWebhookEvent } from "@/lib/localStore";
import { buildFallbackTimeline } from "@/lib/orderHelpers";
import { PERMISSIONS, hasAnyPermission } from "@/lib/rbac";
import { allocateFefoBatches, OrderServiceError, placeOrderSecure } from "@/lib/services/orderService.ts";
import { resolveDeliveryFee, resolveMinimumOrder } from "@/lib/storeRules";
import { Route as MoyasarWebhookRoute } from "@/routes/api/webhooks.moyasar";
import { Route as TapWebhookRoute } from "@/routes/api/webhooks.tap";

const ORIG_ENV = {
  DATABASE_URL: process.env.DATABASE_URL,
  PAYMENT_ENABLED: process.env.PAYMENT_ENABLED,
  MOYASAR_WEBHOOK_SECRET: process.env.MOYASAR_WEBHOOK_SECRET,
  TAP_WEBHOOK_SECRET: process.env.TAP_WEBHOOK_SECRET,
};

afterEach(() => {
  vi.restoreAllMocks();
  for (const [k, v] of Object.entries(ORIG_ENV)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe("Production Audit #1: Extended Order Lifecycle & Stock Restoration Guards", () => {
  it("supports all 10 operational statuses backward-compatibly and prevents terminal exits", () => {
    expect(ORDER_STATUSES).toEqual([
      "placed",
      "needs_review",
      "confirmed",
      "preparing",
      "ready_for_delivery",
      "out_for_delivery",
      "delivered",
      "failed_delivery",
      "returned",
      "cancelled",
    ]);

    expect(isValidStatusTransition("placed", "needs_review")).toBe(true);
    expect(isValidStatusTransition("needs_review", "preparing")).toBe(true);
    expect(isValidStatusTransition("preparing", "ready_for_delivery")).toBe(true);
    expect(isValidStatusTransition("ready_for_delivery", "out_for_delivery")).toBe(true);
    expect(isValidStatusTransition("out_for_delivery", "failed_delivery")).toBe(true);
    expect(isValidStatusTransition("failed_delivery", "out_for_delivery")).toBe(true);
    expect(isValidStatusTransition("failed_delivery", "returned")).toBe(true);
    expect(isValidStatusTransition("out_for_delivery", "returned")).toBe(true);

    // Terminal statuses cannot transition anywhere
    for (const terminal of ["delivered", "returned", "cancelled"]) {
      expect(isTerminalStatus(terminal)).toBe(true);
      for (const next of ORDER_STATUSES) {
        expect(isValidStatusTransition(terminal, next)).toBe(false);
      }
    }

    // Skipped transitions blocked
    expect(isValidStatusTransition("placed", "ready_for_delivery")).toBe(false);
    expect(isValidStatusTransition("placed", "returned")).toBe(false);

    // Every status has a localized Arabic label and renders clean fallback timelines
    const statusPillSrc = readFileSync(path.resolve("src/components/fresh/StatusPill.jsx"), "utf8");
    for (const st of ORDER_STATUSES) {
      const tl = buildFallbackTimeline(st, "2026-12-24T10:00:00.000Z");
      const entry = tl.find((s) => s.status === st);
      expect(entry).toBeTruthy();
      expect(entry.label).not.toBe(st);
      expect(statusPillSrc).toContain(st);
    }
    const returnTimeline = buildFallbackTimeline("returned", "2026-12-24T10:00:00.000Z");
    expect(returnTimeline.some((s) => s.status === "returned" && s.done)).toBe(true);
  });

  it("guards against duplicate stock restoration and enforces inspection_pending on perishable returns", () => {
    expect(canRestoreStock({ stockDeducted: true })).toBe(true);
    expect(canRestoreStock({ stockDeducted: false })).toBe(false);

    const pgStoreSrc = readFileSync(path.resolve("src/lib/server/pgStore.server.ts"), "utf8");
    expect(pgStoreSrc).toContain('nextStatus === "cancelled" && order.stockDeducted');
    expect(pgStoreSrc).toContain('nextStatus === "returned" ? "inspection_pending"');
    expect(pgStoreSrc).toContain("pgAdminInspectReturnedOrder");
    expect(pgStoreSrc).toContain("stockDeducted = false;");

    const serverFnsSrc = readFileSync(path.resolve("src/lib/server-fns.js"), "utf8");
    expect(serverFnsSrc).toContain('data.status === "cancelled" && canRestoreStock(order)');
    expect(serverFnsSrc).toContain("adminInspectReturnedOrder");
  });
});

describe("Production Audit #2: COD Settlement & RBAC Enforcement", () => {
  it("validates COD settlement rules (cash-only, non-terminal, exact amount, idempotent, audit logged)", async () => {
    delete process.env.DATABASE_URL;
    const dbMod = await import("@/lib/db/index.ts");
    const { pgAdminRecordCodCollection } = await import("@/lib/server/pgStore.server.ts");

    const validOrderId = "11111111-1111-4111-8111-111111111111";
    const actorId = "22222222-2222-4222-8222-222222222222";
    const insertedAuditLogs = [];
    let currentOrder = {
      id: validOrderId,
      code: "FRESH-COD-1",
      customerId: actorId,
      customerName: "عميل نقدي",
      customerPhone: "0500000000",
      addressLabel: "المنزل",
      addressDetails: "العليا",
      city: "الرياض",
      status: "delivered",
      subtotalHalalas: 3500,
      discountAmount: 0,
      totalAmount: 5000,
      taxAmount: 0,
      deliveryFee: 1500,
      paymentMethodId: "cash",
      paymentStatus: "pending",
      paymentProvider: null,
      paymentRef: null,
      notes: "",
      stockDeducted: true,
      idempotencyKey: "idem-cod-1",
      createdAt: new Date("2026-12-24T10:00:00.000Z"),
      updatedAt: new Date("2026-12-24T10:00:00.000Z"),
    };

    const makeChain = (rows) => {
      const chain = {
        from: () => chain,
        where: () => chain,
        for: () => chain,
        orderBy: () => Promise.resolve(rows),
        limit: () => Promise.resolve(rows),
        then: (res, rej) => Promise.resolve(rows).then(res, rej),
      };
      return chain;
    };

    const fakeTx = {
      select: () => {
        let isOrderQuery = false;
        return {
          from: (tbl) => {
            isOrderQuery = tbl && "paymentMethodId" in tbl;
            if (isOrderQuery) return makeChain([currentOrder]);
            return makeChain([]);
          },
        };
      },
      update: () => ({
        set: (vals) => ({
          where: () => ({
            returning: async () => {
              currentOrder = { ...currentOrder, ...vals };
              return [currentOrder];
            },
          }),
        }),
      }),
      insert: () => ({
        values: async (val) => {
          insertedAuditLogs.push(val);
          return [val];
        },
      }),
    };

    vi.spyOn(dbMod, "getDb").mockReturnValue({
      transaction: async (fn) => fn(fakeTx),
    });

    // Rejects mismatched amount
    await expect(
      pgAdminRecordCodCollection(validOrderId, { collectedAmountHalalas: 4999 }, actorId),
    ).rejects.toMatchObject({ status: 400 });

    // Rejects card order for COD settlement
    currentOrder.paymentMethodId = "card";
    await expect(pgAdminRecordCodCollection(validOrderId, {}, actorId)).rejects.toMatchObject({
      status: 400,
    });
    currentOrder.paymentMethodId = "cash";

    // Rejects cancelled/returned orders
    currentOrder.status = "cancelled";
    await expect(pgAdminRecordCodCollection(validOrderId, {}, actorId)).rejects.toMatchObject({
      status: 400,
    });
    currentOrder.status = "delivered";

    // Valid settlement marks paid + creates audit log
    const settled = await pgAdminRecordCodCollection(
      validOrderId,
      { collectedAmountHalalas: 5000, note: "تم الاستلام نقداً" },
      actorId,
    );
    expect(settled.paymentStatus).toBe("paid");
    expect(settled.paymentProvider).toBe("cod");
    expect(settled.paymentRef).toBe("COD-FRESH-COD-1");
    expect(insertedAuditLogs).toHaveLength(1);
    expect(insertedAuditLogs[0].action).toBe("COD_PAYMENT_COLLECTED");

    // Replaying COD collection is idempotent and does not write duplicate audit logs
    const replayed = await pgAdminRecordCodCollection(validOrderId, { collectedAmountHalalas: 5000 }, actorId);
    expect(replayed.paymentStatus).toBe("paid");
    expect(insertedAuditLogs).toHaveLength(1);

    // RBAC check for COD route
    expect(
      hasAnyPermission({ role: "driver" }, [
        PERMISSIONS.ORDERS_MANAGE,
        PERMISSIONS.FINANCE_VIEW,
        PERMISSIONS.DELIVERY_MANAGE,
      ]),
    ).toBe(true);
    expect(
      hasAnyPermission({ role: "viewer" }, [
        PERMISSIONS.ORDERS_MANAGE,
        PERMISSIONS.FINANCE_VIEW,
        PERMISSIONS.DELIVERY_MANAGE,
      ]),
    ).toBe(false);
  });
});

describe("Production Audit #3: Webhook Fail-Closed, Amount/Currency Reconciliation & Anti-Downgrade", () => {
  it("keeps webhook endpoints fail-closed (503) when PAYMENT_ENABLED=false", async () => {
    process.env.PAYMENT_ENABLED = "false";
    const moyasarPost = MoyasarWebhookRoute.options.server.handlers.POST;
    const tapPost = TapWebhookRoute.options.server.handlers.POST;

    const moyRes = await moyasarPost({
      request: new Request("https://fresh.sa/api/webhooks/moyasar", { method: "POST", body: "{}" }),
    });
    expect(moyRes.status).toBe(503);

    const tapRes = await tapPost({
      request: new Request("https://fresh.sa/api/webhooks/tap", { method: "POST", body: "{}" }),
    });
    expect(tapRes.status).toBe(503);
  });

  it("rejects tampered signatures (401), currency/amount mismatches, and stale downgrades when PAYMENT_ENABLED=true", async () => {
    delete process.env.DATABASE_URL;
    process.env.PAYMENT_ENABLED = "true";
    process.env.MOYASAR_WEBHOOK_SECRET = "moyasar-audit-secret";
    process.env.TAP_WEBHOOK_SECRET = "tap-audit-secret";

    const moyasarPost = MoyasarWebhookRoute.options.server.handlers.POST;
    const badSigRes = await moyasarPost({
      request: new Request("https://fresh.sa/api/webhooks/moyasar", {
        method: "POST",
        headers: { "content-type": "application/json", "x-moyasar-signature": "bad-sig" },
        body: JSON.stringify({ id: "e_bad" }),
      }),
    });
    expect(badSigRes.status).toBe(401);

    const order = await localEntities.Order.create({
      code: `FR-AUD-${Date.now()}`,
      status: "placed",
      paymentStatus: "pending",
      totalHalalas: 5000,
    });

    // Wrong amount (100 halalas instead of 5000) -> mismatch: true, orderUpdated: false
    const underpaidPayload = {
      id: `evt_under_${Date.now()}`,
      type: "payment_paid",
      data: {
        id: "pay_under",
        status: "paid",
        amount: 100,
        currency: "SAR",
        metadata: { orderId: order.id },
      },
    };
    const underRaw = JSON.stringify(underpaidPayload);
    const underSig = createHmac("sha256", "moyasar-audit-secret").update(underRaw).digest("hex");
    const underRes = await moyasarPost({
      request: new Request("https://fresh.sa/api/webhooks/moyasar", {
        method: "POST",
        headers: { "content-type": "application/json", "x-moyasar-signature": underSig },
        body: underRaw,
      }),
    });
    expect(underRes.status).toBe(200);
    expect(await underRes.json()).toEqual({
      received: true,
      duplicate: false,
      orderUpdated: false,
      mismatch: true,
    });
    expect((await localEntities.Order.get(order.id)).paymentStatus).toBe("pending");

    // Non-SAR currency rejected
    const usdRes = await recordLocalPaymentWebhookEvent({
      provider: "tap",
      eventId: `evt_usd_${Date.now()}`,
      orderId: order.id,
      paymentStatus: "CAPTURED",
      paymentRef: "chg_usd",
      expectedAmountHalalas: 5000,
      currency: "USD",
    });
    expect(usdRes).toEqual({ duplicate: false, orderUpdated: false, mismatch: true });

    // Settle order legitimately, then ensure stale "failed" webhook cannot downgrade "paid" -> "failed"
    const paidRes = await recordLocalPaymentWebhookEvent({
      provider: "moyasar",
      eventId: `evt_paid_${Date.now()}`,
      orderId: order.id,
      paymentStatus: "paid",
      paymentRef: "pay_ok",
      expectedAmountHalalas: 5000,
      currency: "SAR",
    });
    expect(paidRes).toEqual({ duplicate: false, orderUpdated: true });

    const staleFailed = await recordLocalPaymentWebhookEvent({
      provider: "moyasar",
      eventId: `evt_stale_fail_${Date.now()}`,
      orderId: order.id,
      paymentStatus: "failed",
      paymentRef: "pay_ok",
      expectedAmountHalalas: 5000,
      currency: "SAR",
    });
    expect(staleFailed).toEqual({ duplicate: false, orderUpdated: false });
    expect((await localEntities.Order.get(order.id)).paymentStatus).toBe("paid");

    // Explicit "refunded" event IS permitted on a settled order
    const refundRes = await recordLocalPaymentWebhookEvent({
      provider: "moyasar",
      eventId: `evt_refund_${Date.now()}`,
      orderId: order.id,
      paymentStatus: "refunded",
      paymentRef: "pay_ok",
      expectedAmountHalalas: 5000,
      currency: "SAR",
    });
    expect(refundRes).toEqual({ duplicate: false, orderUpdated: true });
    expect((await localEntities.Order.get(order.id)).paymentStatus).toBe("refunded");
  });
});

describe("Production Audit #4: Checkout Security, FEFO Expiry & Rate Limits", () => {
  it("blocks expired FEFO stock and rejects tampered client totals/fees", () => {
    const fefo = allocateFefoBatches(
      [{ id: "b-exp", quantity: "10.000", expiryDate: "2026-12-01" }],
      1,
      "2026-12-24",
    );
    expect(fefo.hasExpiredOnlyStock).toBe(true);
    expect(fefo.allocations).toHaveLength(0);

    const { valid, pricedItems } = validateAndPriceItems(
      [{ productId: "p1", quantity: 2, priceHalalas: 1 }],
      {
        p1: {
          id: "p1",
          name: "تفاح",
          active: true,
          unit: "kg",
          unitLabel: "كجم",
          step: 0.5,
          priceHalalas: 1500,
          stock: 10,
        },
      },
    );
    expect(valid).toBe(true);
    expect(pricedItems[0].priceHalalas).toBe(1500);
    expect(pricedItems[0].lineTotalHalalas).toBe(3000);

    const totals = computeOrderTotals(pricedItems, {
      minOrderHalalas: 2000,
      deliveryFeeHalalas: 1500,
      freeDeliveryOverHalalas: 10000,
    });
    expect(totals.meetsMinimum).toBe(true);
    expect(totals.deliveryFeeHalalas).toBe(1500);
    expect(totals.totalHalalas).toBe(4500);
  });

  it("rejects invalid placeOrderSecure payloads and enforces rate limits on placeOrder & submitContactMessage", async () => {
    await expect(
      placeOrderSecure(
        {
          customerId: "bad-uuid",
          idempotencyKey: "123",
          items: [],
        },
        {},
      ),
    ).rejects.toThrow(OrderServiceError);

    const serverFnsSrc = readFileSync(path.resolve("src/lib/server-fns.js"), "utf8");
    expect(serverFnsSrc).toContain('consumeAuthRateLimit("order_place"');
    expect(serverFnsSrc).toContain('consumeAuthRateLimit("contact_message"');
    expect(serverFnsSrc).toContain("CONTACT_MESSAGE_SUBMITTED");
  });
});

describe("Production Audit #5: Store Rules, Policy Consistency & Environment Hygiene", () => {
  it("keeps delivery fee/minimum consistent and avoids stale .demo emails or fake CR/VAT numbers", () => {
    expect(DEFAULT_STORE_SETTINGS.email).toBe("care@fresh.sa");
    expect(resolveMinimumOrder(DEFAULT_STORE_SETTINGS)).toBe(2000);
    expect(resolveDeliveryFee(5000, DEFAULT_STORE_SETTINGS)).toBe(1500);
    expect(resolveDeliveryFee(10000, DEFAULT_STORE_SETTINGS)).toBe(0);

    const shippingSrc = readFileSync(path.resolve("src/routes/_fresh/shipping-policy.jsx"), "utf8");
    expect(shippingSrc).toContain("storeSettingsQueryOptions");
    expect(shippingSrc).toContain("DELIVERY_SLOTS");

    const termsSrc = readFileSync(path.resolve("src/routes/_fresh/terms.jsx"), "utf8");
    expect(termsSrc).toContain("storeSettingsQueryOptions");
    expect(termsSrc).toContain("قيد الاستكمال والتوثيق");

    const contactSrc = readFileSync(path.resolve("src/routes/_fresh/contact.jsx"), "utf8");
    expect(contactSrc).toContain("submitContactMessage");
    expect(contactSrc).not.toContain("fresh.demo");

    const adminValidationSrc = readFileSync(path.resolve("src/lib/adminValidation.js"), "utf8");
    expect(adminValidationSrc).not.toContain("fresh.demo");
  });

  it("ships sanitized .env.production.example and env.production.template without real secrets or placeholder refs", () => {
    expect(existsSync(path.resolve(".env.production.example"))).toBe(true);
    const envProdExample = readFileSync(path.resolve(".env.production.example"), "utf8");
    expect(envProdExample).toContain("DATABASE_URL=");
    expect(envProdExample).toContain("SESSION_SECRET=");
    expect(envProdExample).toContain("PAYMENT_ENABLED=false");
    expect(envProdExample).not.toContain("itmaktnwjgrqekokcjjt");

    const envTemplate = readFileSync(path.resolve("env.production.template"), "utf8");
    expect(envTemplate).not.toContain("itmaktnwjgrqekokcjjt");
    expect(envTemplate).not.toContain("AI Cinematic");
  });
});
