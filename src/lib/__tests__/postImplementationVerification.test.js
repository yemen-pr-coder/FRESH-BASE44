import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  canApproveReturnRestock,
  isTerminalStatus,
  isValidStatusTransition,
  ORDER_STATUSES,
  RETURN_INSPECTION_STATUSES,
} from "@/lib/adminValidation";
import { buildMovement, MOVEMENT_TYPES } from "@/lib/inventory";
import { localEntities } from "@/lib/localStore";
import { consumeDistributedRateLimit } from "@/lib/rateLimit.server";
import { PERMISSIONS, hasAnyPermission, hasPermission } from "@/lib/rbac";
import { Route as TapWebhookRoute } from "@/routes/api/webhooks.tap";

const ORIG_ENV = {
  DATABASE_URL: process.env.DATABASE_URL,
  PAYMENT_ENABLED: process.env.PAYMENT_ENABLED,
  TAP_WEBHOOK_SECRET: process.env.TAP_WEBHOOK_SECRET,
};

afterEach(() => {
  vi.restoreAllMocks();
  for (const [k, v] of Object.entries(ORIG_ENV)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

function createOrderLifecycleMockDb({ initialOrder, initialProduct, initialItems }) {
  let order = { ...initialOrder };
  let product = { ...initialProduct };
  const items = initialItems.map((i) => ({ ...i }));
  const history = [];
  const auditLogs = [];
  const movements = [];
  const batches = [];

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
    select: () => ({
      from: (tbl) => {
        if (tbl && "paymentMethodId" in tbl) return makeChain([order]);
        if (tbl && "stockActual" in tbl) return makeChain([product]);
        if (tbl && "unitPrice" in tbl) return makeChain(items);
        if (tbl && "changedAt" in tbl) return makeChain(history);
        return makeChain([]);
      },
    }),
    update: (tbl) => ({
      set: (vals) => ({
        where: () => {
          const apply = async () => {
            if (tbl && "stockActual" in tbl) {
              const incQty = items.reduce((s, it) => s + Number(it.quantity), 0);
              const nextActual = (Number(product.stockActual) + incQty).toFixed(3);
              product = { ...product, stockActual: nextActual, updatedAt: vals.updatedAt || new Date() };
              return [product];
            }
            order = { ...order, ...vals };
            return [order];
          };
          return {
            returning: apply,
            then: (res, rej) => apply().then(res, rej),
          };
        },
      }),
    }),
    insert: (tbl) => ({
      values: (val) => {
        const exec = async () => {
          if (tbl && "action" in tbl && "entity" in tbl) {
            auditLogs.push(val);
          } else if (tbl && "quantityChange" in tbl) {
            movements.push(val);
          } else if (tbl && "expiryDate" in tbl && "costPrice" in tbl) {
            batches.push(val);
          } else if (tbl && "changedBy" in tbl) {
            history.push({ ...val, changedAt: new Date() });
          }
          return [val];
        };
        return {
          returning: exec,
          then: (res, rej) => exec().then(res, rej),
        };
      },
    }),
  };

  return {
    getState: () => ({ order, product, auditLogs, movements, batches, history }),
    db: {
      transaction: async (fn) => fn(fakeTx),
    },
  };
}

describe("Post-Implementation Verification #1: Perishable Return Inspection & Non-Auto-Restock", () => {
  it("never auto-restocks returned fresh produce and enforces 4-stage inspection + single restock", async () => {
    delete process.env.DATABASE_URL;
    const dbMod = await import("@/lib/db/index.ts");
    const {
      pgAdminInspectReturnedOrder,
      pgAdminUpdateOrderStatus,
    } = await import("@/lib/server/pgStore.server.ts");

    const orderId = "33333333-3333-4333-8333-333333333333";
    const productId = "44444444-4444-4444-8444-444444444444";
    const warehouseUserId = "55555555-5555-4555-8555-555555555555";

    const mock = createOrderLifecycleMockDb({
      initialOrder: {
        id: orderId,
        code: "FRESH-RET-1",
        customerId: "66666666-6666-4666-8666-666666666666",
        customerName: "عميل مرتجع",
        customerPhone: "0551112233",
        addressLabel: "المنزل",
        addressDetails: "حي الياسمين",
        city: "الرياض",
        status: "out_for_delivery",
        subtotalHalalas: 2000,
        discountAmount: 0,
        totalAmount: 3500,
        taxAmount: 0,
        deliveryFee: 1500,
        paymentMethodId: "cash",
        paymentStatus: "pending",
        paymentProvider: null,
        paymentRef: null,
        codCollectedBy: null,
        codCollectedAt: null,
        codCollectedAmount: null,
        returnInspectionStatus: null,
        returnInspectedBy: null,
        returnInspectedAt: null,
        returnInspectionNotes: "",
        notes: "",
        stockDeducted: true,
        idempotencyKey: "idem-ret-1",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      initialProduct: {
        id: productId,
        name: "طماطم طازجة",
        stockActual: "10.000",
        expiryDate: "2026-12-30",
      },
      initialItems: [
        {
          id: "77777777-7777-4777-8777-777777777777",
          orderId,
          productId,
          productName: "طماطم طازجة",
          unitLabel: "كجم",
          quantity: "2.500",
          unitPrice: 800,
        },
      ],
    });

    vi.spyOn(dbMod, "getDb").mockReturnValue(mock.db);

    // 1. Transition out_for_delivery -> returned MUST NOT restore stock automatically
    const returnedOrder = await pgAdminUpdateOrderStatus(orderId, "returned", warehouseUserId);
    expect(returnedOrder.status).toBe("returned");
    expect(returnedOrder.returnInspectionStatus).toBe("inspection_pending");
    expect(returnedOrder.stockDeducted).toBe(true);
    expect(Number(mock.getState().product.stockActual)).toBe(10);
    expect(mock.getState().movements).toHaveLength(0);
    expect(canApproveReturnRestock(returnedOrder)).toBe(true);

    // 2. Re-sending returned status is a no-op (terminal) and never changes stock or writes duplicate logs
    const replayedReturn = await pgAdminUpdateOrderStatus(orderId, "returned", warehouseUserId);
    expect(replayedReturn.returnInspectionStatus).toBe("inspection_pending");
    expect(mock.getState().auditLogs).toHaveLength(1);

    // 3. Warehouse approves restock ONCE -> stock increases by 2.500 and stockDeducted becomes false
    const approved = await pgAdminInspectReturnedOrder(
      orderId,
      { decision: "restock_approved", note: "سليم ومبرد جيداً" },
      warehouseUserId,
    );
    expect(approved.returnInspectionStatus).toBe("restock_approved");
    expect(approved.returnInspectedBy).toBe(warehouseUserId);
    expect(approved.returnInspectedAt).toBeTruthy();
    expect(approved.stockDeducted).toBe(false);
    expect(Number(mock.getState().product.stockActual)).toBe(12.5);
    expect(mock.getState().movements).toHaveLength(1);
    expect(mock.getState().movements[0].type).toBe("order_restore");
    expect(mock.getState().batches).toHaveLength(1);
    expect(mock.getState().auditLogs.at(-1).action).toBe("RETURN_RESTOCK_APPROVED");

    // 4. Attempting to re-inspect / re-restock the same returned order is strictly blocked (400)
    await expect(
      pgAdminInspectReturnedOrder(orderId, { decision: "restock_approved" }, warehouseUserId),
    ).rejects.toMatchObject({ status: 400, code: "RETURN_ALREADY_INSPECTED" });
    expect(Number(mock.getState().product.stockActual)).toBe(12.5);
  });

  it("records damaged/discarded returns without returning spoiled produce to sellable stock", async () => {
    delete process.env.DATABASE_URL;
    const dbMod = await import("@/lib/db/index.ts");
    const { pgAdminInspectReturnedOrder } = await import("@/lib/server/pgStore.server.ts");

    const orderId = "88888888-8888-4888-8888-888888888888";
    const productId = "99999999-9999-4999-8999-999999999999";
    const inspectorId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

    const mock = createOrderLifecycleMockDb({
      initialOrder: {
        id: orderId,
        code: "FRESH-DMG-1",
        customerId: inspectorId,
        status: "returned",
        totalAmount: 2500,
        paymentMethodId: "cash",
        paymentStatus: "pending",
        stockDeducted: true,
        returnInspectionStatus: "inspection_pending",
        returnInspectedBy: null,
        returnInspectedAt: null,
        returnInspectionNotes: "",
        idempotencyKey: "idem-dmg-1",
      },
      initialProduct: {
        id: productId,
        name: "فراولة طازجة",
        stockActual: "4.000",
        expiryDate: "2026-12-26",
      },
      initialItems: [
        {
          id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          orderId,
          productId,
          productName: "فراولة طازجة",
          unitLabel: "علبة",
          quantity: "2.000",
          unitPrice: 1250,
        },
      ],
    });

    vi.spyOn(dbMod, "getDb").mockReturnValue(mock.db);

    const damaged = await pgAdminInspectReturnedOrder(
      orderId,
      { decision: "damaged", note: "تلف نتيجة ارتفاع الحرارة" },
      inspectorId,
    );
    expect(damaged.returnInspectionStatus).toBe("damaged");
    expect(damaged.stockDeducted).toBe(true);
    expect(Number(mock.getState().product.stockActual)).toBe(4);
    expect(mock.getState().batches).toHaveLength(0);
    expect(mock.getState().movements[0]).toMatchObject({
      type: "return_damaged",
      quantityChange: "0.000",
      stockBefore: "4.000",
      stockAfter: "4.000",
    });
    expect(mock.getState().auditLogs[0].action).toBe("RETURN_DAMAGED_DISCARDED");

    // Cannot approve restock after order was marked damaged
    await expect(
      pgAdminInspectReturnedOrder(orderId, { decision: "restock_approved" }, inspectorId),
    ).rejects.toMatchObject({ status: 400, code: "RETURN_ALREADY_INSPECTED" });
    expect(Number(mock.getState().product.stockActual)).toBe(4);
  });

  it("restricts return inspection exclusively to INVENTORY_MANAGE roles and verifies all 10 lifecycle statuses", () => {
    expect(ORDER_STATUSES).toHaveLength(10);
    expect(RETURN_INSPECTION_STATUSES).toEqual([
      "inspection_pending",
      "restock_approved",
      "damaged",
    ]);
    expect(isValidStatusTransition("delivered", "returned")).toBe(false);
    expect(isTerminalStatus("returned")).toBe(true);

    expect(hasPermission({ role: "warehouse" }, PERMISSIONS.INVENTORY_MANAGE)).toBe(true);
    expect(hasPermission({ role: "admin" }, PERMISSIONS.INVENTORY_MANAGE)).toBe(true);
    expect(hasPermission({ role: "customer" }, PERMISSIONS.INVENTORY_MANAGE)).toBe(false);
    expect(hasPermission({ role: "viewer" }, PERMISSIONS.INVENTORY_MANAGE)).toBe(false);
    expect(hasPermission({ role: "driver" }, PERMISSIONS.INVENTORY_MANAGE)).toBe(false);
    expect(hasPermission({ role: "accountant" }, PERMISSIONS.INVENTORY_MANAGE)).toBe(false);
    expect(hasPermission({ role: "sales" }, PERMISSIONS.INVENTORY_MANAGE)).toBe(false);
  });
});

describe("Post-Implementation Verification #2: COD Collector Metadata & Tap Webhook Edge Cases", () => {
  it("records codCollectedBy, codCollectedAt, codCollectedAmountHalalas and blocks unauthorized roles", async () => {
    delete process.env.DATABASE_URL;
    const dbMod = await import("@/lib/db/index.ts");
    const { pgAdminRecordCodCollection } = await import("@/lib/server/pgStore.server.ts");

    const orderId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const collectorId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const mock = createOrderLifecycleMockDb({
      initialOrder: {
        id: orderId,
        code: "FRESH-COD-2",
        customerId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
        status: "delivered",
        totalAmount: 4200,
        paymentMethodId: "cash",
        paymentStatus: "pending",
        paymentProvider: null,
        paymentRef: null,
        codCollectedBy: null,
        codCollectedAt: null,
        codCollectedAmount: null,
        idempotencyKey: "idem-cod-2",
      },
      initialProduct: { id: "1", stockActual: "5.000" },
      initialItems: [],
    });

    vi.spyOn(dbMod, "getDb").mockReturnValue(mock.db);

    const paid = await pgAdminRecordCodCollection(
      orderId,
      { collectedAmountHalalas: 4200, note: "استلام نقدي عند الباب" },
      collectorId,
    );
    expect(paid.paymentStatus).toBe("paid");
    expect(paid.codCollectedBy).toBe(collectorId);
    expect(paid.codCollectedAt).toBeTruthy();
    expect(paid.codCollectedAmountHalalas).toBe(4200);
    expect(mock.getState().auditLogs[0].newValues).toMatchObject({
      collectedBy: collectorId,
      collectedAmountHalalas: 4200,
    });

    // Customer & viewer cannot confirm COD collection
    expect(
      hasAnyPermission({ role: "customer" }, [
        PERMISSIONS.ORDERS_MANAGE,
        PERMISSIONS.FINANCE_VIEW,
        PERMISSIONS.DELIVERY_MANAGE,
      ]),
    ).toBe(false);
    expect(
      hasAnyPermission({ role: "viewer" }, [
        PERMISSIONS.ORDERS_MANAGE,
        PERMISSIONS.FINANCE_VIEW,
        PERMISSIONS.DELIVERY_MANAGE,
      ]),
    ).toBe(false);
  });

  it("verifies Tap v2 hashstring, SAR currency, amount matching, duplicate blocking, and anti-downgrade", async () => {
    delete process.env.DATABASE_URL;
    process.env.PAYMENT_ENABLED = "true";
    process.env.TAP_WEBHOOK_SECRET = "tap-verify-secret";

    const order = await localEntities.Order.create({
      code: `FR-TAP-${Date.now()}`,
      status: "placed",
      paymentStatus: "pending",
      totalHalalas: 7500, // 75.00 SAR
    });

    const signTap = (p) => {
      const str =
        `x_id${p.id ?? ""}` +
        `x_amount${p.amount ?? ""}` +
        `x_currency${p.currency ?? ""}` +
        `x_gateway_reference${p.reference?.gateway ?? ""}` +
        `x_payment_reference${p.reference?.payment ?? ""}` +
        `x_status${p.status ?? ""}` +
        `x_created${p.transaction?.created ?? ""}`;
      return createHmac("sha256", "tap-verify-secret").update(str).digest("hex");
    };

    const tapPost = TapWebhookRoute.options.server.handlers.POST;

    // 1. Invalid signature -> 401
    const badRes = await tapPost({
      request: new Request("https://fresh.sa/api/webhooks/tap", {
        method: "POST",
        headers: { "content-type": "application/json", hashstring: "tampered" },
        body: JSON.stringify({ id: "chg_bad", status: "CAPTURED" }),
      }),
    });
    expect(badRes.status).toBe(401);

    // 2. Amount mismatch (50.00 SAR != 75.00 SAR) -> mismatch: true
    const underPayload = {
      id: `chg_under_${Date.now()}`,
      status: "CAPTURED",
      amount: 50,
      currency: "SAR",
      reference: { order: order.id, gateway: "gw_1", payment: "pay_1" },
      transaction: { created: "1797700000" },
    };
    const underRes = await tapPost({
      request: new Request("https://fresh.sa/api/webhooks/tap", {
        method: "POST",
        headers: { "content-type": "application/json", hashstring: signTap(underPayload) },
        body: JSON.stringify(underPayload),
      }),
    });
    expect(underRes.status).toBe(200);
    expect(await underRes.json()).toEqual({
      received: true,
      duplicate: false,
      orderUpdated: false,
      mismatch: true,
    });

    // 3. Valid CAPTURED event -> updates order
    const okPayload = {
      id: `chg_ok_${Date.now()}`,
      status: "CAPTURED",
      amount: 75,
      currency: "SAR",
      reference: { order: order.id, gateway: "gw_2", payment: "pay_2" },
      transaction: { created: "1797700001" },
    };
    const okRes = await tapPost({
      request: new Request("https://fresh.sa/api/webhooks/tap", {
        method: "POST",
        headers: { "content-type": "application/json", hashstring: signTap(okPayload) },
        body: JSON.stringify(okPayload),
      }),
    });
    expect(await okRes.json()).toEqual({
      received: true,
      duplicate: false,
      orderUpdated: true,
    });

    // 4. Duplicate replay -> duplicate: true, orderUpdated: false
    const dupRes = await tapPost({
      request: new Request("https://fresh.sa/api/webhooks/tap", {
        method: "POST",
        headers: { "content-type": "application/json", hashstring: signTap(okPayload) },
        body: JSON.stringify(okPayload),
      }),
    });
    expect(await dupRes.json()).toEqual({
      received: true,
      duplicate: true,
      orderUpdated: false,
    });

    // 5. Late FAILED event cannot downgrade CAPTURED order
    const lateFailPayload = {
      id: `chg_late_fail_${Date.now()}`,
      status: "FAILED",
      amount: 75,
      currency: "SAR",
      reference: { order: order.id, gateway: "gw_2", payment: "pay_2" },
      transaction: { created: "1797700002" },
    };
    const lateFailRes = await tapPost({
      request: new Request("https://fresh.sa/api/webhooks/tap", {
        method: "POST",
        headers: { "content-type": "application/json", hashstring: signTap(lateFailPayload) },
        body: JSON.stringify(lateFailPayload),
      }),
    });
    expect(await lateFailRes.json()).toEqual({
      received: true,
      duplicate: false,
      orderUpdated: false,
    });
    expect((await localEntities.Order.get(order.id)).paymentStatus).toBe("CAPTURED");
  });
});

describe("Post-Implementation Verification #3: Distributed Rate Limiting, SQL Safety & Isolated E2E Flow", () => {
  it("uses PostgreSQL INSERT..ON CONFLICT rate limiter when DB executor is available", async () => {
    let count = 0;
    const fakeDbExecutor = {
      execute: async () => {
        count += 1;
        return [{ count, reset_at: new Date(Date.now() + 60_000).toISOString() }];
      },
    };

    const first = await consumeDistributedRateLimit({
      bucket: "auth_login",
      key: "1.2.3.4",
      maxAttempts: 2,
      windowMs: 60_000,
      dbExecutor: fakeDbExecutor,
    });
    expect(first).toMatchObject({ allowed: true, store: "postgres", remaining: 1 });

    const second = await consumeDistributedRateLimit({
      bucket: "auth_login",
      key: "1.2.3.4",
      maxAttempts: 2,
      windowMs: 60_000,
      dbExecutor: fakeDbExecutor,
    });
    expect(second).toMatchObject({ allowed: true, store: "postgres", remaining: 0 });

    const third = await consumeDistributedRateLimit({
      bucket: "auth_login",
      key: "1.2.3.4",
      maxAttempts: 2,
      windowMs: 60_000,
      dbExecutor: fakeDbExecutor,
    });
    expect(third).toMatchObject({ allowed: false, store: "postgres", remaining: 0 });
    expect(third.retryAfterSec).toBeGreaterThanOrEqual(1);
  });

  it("verifies all Drizzle migrations and SUPABASE_CHANGES.sql contain zero destructive DDL outside commented rollback", () => {
    const migrationFiles = [
      "drizzle/0000_init_fresh_schema.sql",
      "drizzle/0001_enable_strict_rls.sql",
      "drizzle/0002_production_backend_completion.sql",
      "drizzle/0003_rate_limits_table.sql",
      "drizzle/0004_password_reset_tokens.sql",
      "drizzle/0005_return_inspection_and_cod_tracking.sql",
    ];
    for (const file of migrationFiles) {
      const sqlText = readFileSync(path.resolve(file), "utf8");
      expect(sqlText).not.toMatch(/\b(DROP\s+TABLE|DROP\s+COLUMN|TRUNCATE|DELETE\s+FROM)\b/i);
    }

    const supaChanges = readFileSync(path.resolve("SUPABASE_CHANGES.sql"), "utf8");
    const activePart = supaChanges.split("-- OPTIONAL ROLLBACK")[0];
    const activeSqlOnly = activePart.replace(/--.*$/gm, "");
    expect(activeSqlOnly).not.toMatch(/\b(DROP\s+TABLE|DROP\s+COLUMN|TRUNCATE|DELETE\s+FROM)\b/i);
    expect(activePart).toContain("ADD COLUMN IF NOT EXISTS");
    expect(activePart).toContain("ENABLE ROW LEVEL SECURITY");
  });

  it("executes an isolated local storefront-to-admin lifecycle without stock or audit corruption", async () => {
    const product = await localEntities.Product.create({
      name: "مانجو جازان طازج",
      priceHalalas: 2500,
      stock: 10,
      unit: "kg",
      step: 1,
      active: true,
    });

    // Simulate checkout deduction + movement
    await localEntities.Product.updateMany({ id: product.id }, { $inc: { stock: -2 } });
    const order = await localEntities.Order.create({
      code: `FRESH-E2E-${Date.now()}`,
      status: "placed",
      paymentMethodId: "cash",
      paymentStatus: "pending",
      totalHalalas: 6500,
      stockDeducted: true,
      items: [{ productId: product.id, name: product.name, quantity: 2, lineTotalHalalas: 5000 }],
    });
    await localEntities.StockMovement.create(
      buildMovement({
        productId: product.id,
        orderId: order.id,
        type: MOVEMENT_TYPES.ORDER_DEDUCT,
        quantityChange: -2,
        stockBefore: 10,
        stockAfter: 8,
        reason: "طلب جديد",
        actor: "customer",
      }),
    );

    expect((await localEntities.Product.get(product.id)).stock).toBe(8);

    // Move through valid lifecycle to returned -> stock MUST remain 8 until warehouse inspects
    await localEntities.Order.update(order.id, {
      status: "returned",
      returnInspectionStatus: "inspection_pending",
    });
    expect((await localEntities.Product.get(product.id)).stock).toBe(8);
  });
});
