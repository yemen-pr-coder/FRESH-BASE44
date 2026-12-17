import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAdmin, requireUser } from "@/lib/auth-middleware";
import {
  validateProduct,
  validatePromotion,
  validateOrder,
  validateStoreSettings,
  isValidStatusTransition,
  isTerminalStatus,
  ORDER_STATUSES,
  DEFAULT_STORE_SETTINGS,
} from "@/lib/adminValidation";
import {
  validateAndPriceItems,
  computeOrderTotals,
  buildOrderPayload,
  canRestoreStock,
  buildMovement,
  MOVEMENT_TYPES,
} from "@/lib/inventory";

// ---------------------------------------------------------------------------
// Public storefront reads (run as the visitor; RLS read is open on these
// entities so anonymous browsing works on the public storefront).
// ---------------------------------------------------------------------------

const PRODUCT_FIELDS = [
  "name", "nameEn", "categoryId", "image", "unit", "unitLabel", "step",
  "priceHalalas", "stock", "active", "description", "tags", "expiryDate",
];

// All active products for the storefront. One call serves home, category,
// search, and favorites pages (small catalog); they filter client-side.
export const listStorefrontProducts = createServerFn({ method: "GET" }).handler(
  async ({ context }) => {
    const page = await context.getBase44().entities.Product.filter(
      { active: true },
      { sort: "name", limit: 500, fields: PRODUCT_FIELDS }
    );
    return page.items;
  }
);

export const getProduct = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) => {
    const b = context.getBase44();
    try {
      const p = await b.entities.Product.get(data.id);
      // Hide inactive products from anonymous storefront visitors.
      if (!p.active) return null;
      return p;
    } catch (err) {
      if (err?.status === 404) return null;
      throw err;
    }
  });

export const listCategories = createServerFn({ method: "GET" }).handler(
  async ({ context }) => {
    const page = await context.getBase44().entities.Category.filter(
      { active: true },
      { sort: "sortOrder", limit: 100, fields: ["name", "slug", "emoji", "sortOrder", "active"] }
    );
    return page.items;
  }
);

// The single active promotion currently within its date range (or the most
// recent active one). Returns null when none is active.
export const getActivePromotion = createServerFn({ method: "GET" }).handler(
  async ({ context }) => {
    const page = await context.getBase44().entities.Promotion.filter(
      { active: true },
      { sort: "-created_date", limit: 20 }
    );
    const today = new Date();
    const inRange = page.items.find((p) => {
      const start = p.startDate ? new Date(p.startDate) : null;
      const end = p.endDate ? new Date(p.endDate) : null;
      if (start && today < start) return false;
      if (end && today > new Date(end.getTime() + 86_400_000)) return false;
      return true;
    });
    return inRange || page.items[0] || null;
  }
);

// All active promotions for the home-page carousel (newest first).
export const listActivePromotions = createServerFn({ method: "GET" }).handler(
  async ({ context }) => {
    const page = await context.getBase44().entities.Promotion.filter(
      { active: true },
      { sort: "-created_date", limit: 10 }
    );
    return page.items;
  }
);

// ---------------------------------------------------------------------------
// Customer order placement. The only way an Order can be created: Order.create
// is admin-only under RLS, and this function writes with the service role after
// recomputing every price and applying the store rules server-side.
// ---------------------------------------------------------------------------

// Only the product ids, the quantities and the delivery/contact details are
// accepted. Prices, line totals, the order subtotal, the delivery fee, the
// grand total and the order status are NEVER read from the request: they are
// recomputed or assigned on the server (see placeOrder).
const OrderInput = z.object({
  items: z.array(z.object({
    productId: z.string().min(1).max(64),
    quantity: z.number().positive(),
  })).min(1).max(100),
  customerName: z.string().max(120).optional(),
  customerPhone: z.string().max(40).optional(),
  addressLabel: z.string().max(120).optional(),
  addressDetails: z.string().max(400).optional(),
  city: z.string().max(120).optional(),
  paymentMethodId: z.string().max(40).optional(),
  idempotencyKey: z.string().max(120).optional(),
});

// Single server-side source for the store configuration. Reads the most
// recently saved record and fills in the documented defaults.
async function readStoreSettings(client) {
  const page = await client.entities.StoreSettings.filter(
    {},
    { sort: "-updated_date", limit: 1 }
  );
  return { ...DEFAULT_STORE_SETTINGS, ...(page.items?.[0] || {}) };
}

const STATUS_LABELS = {
  placed: "تم الطلب",
  confirmed: "تأكيد الطلب",
  preparing: "قيد التجهيز",
  out_for_delivery: "خرج للتوصيل",
  delivered: "تم التوصيل",
  cancelled: "ملغي",
};

// Place an order with server-authoritative pricing, conditional atomic stock
// deduction, stock-movement audit, and idempotent duplicate prevention.
//
// Concurrency model: the platform does NOT expose multi-entity transactions.
// The single concurrency-safe primitive is a conditional updateMany:
//   Product.updateMany({ id, stock: { $gte: qty } }, { $inc: { stock: -qty } })
// which reports `updated: 1` only when the stock condition held at the moment
// of the update. Two orders racing for the last unit therefore cannot both
// succeed: the second sees `updated: 0` and the order is rejected. This is a
// single-document conditional update; the platform docs do not explicitly
// document its atomicity guarantee, so it is verified by a live concurrency
// probe (see audit report) rather than assumed.
//
// Ordering for fail-closed safety (no transactions available):
//   1. idempotency check  2. validate + reprice  3. resolve the delivery fee and
//   the minimum order from the saved StoreSettings and reject early  4. decrement
//   all (compensate on partial failure)  5. record movements  6. create order
//   7. if create fails, compensate all decrements. Stock is only permanently
//   deducted when the order is successfully created, and a rejected order
//   (empty cart, unavailable product, below minimum) touches no stock at all.
//
// The order record is written with the service role because Order.create is
// admin-only under RLS — a customer can no longer create an order directly
// through the public SDK.
export const placeOrder = createServerFn({ method: "POST" })
  .validator(OrderInput)
  .handler(async ({ data, context }) => {
    // Service role: stock deduction and movement writes are privileged (Product
    // update + StockMovement create are admin-only under RLS), so the anonymous
    // customer's visitor client cannot perform them. Service role bypasses RLS
    // and is the trust boundary for these privileged writes.
    const admin = context.getBase44().asServiceRole;

    // 1. Idempotency: a repeated submission with the same key returns the
    //    original order without deducting stock again.
    if (data.idempotencyKey) {
      const existing = await admin.entities.Order.filter(
        { idempotencyKey: data.idempotencyKey },
        { limit: 1, fields: ["id", "code", "status", "totalHalalas", "items", "stockDeducted"] }
      );
      if (existing.items.length) return existing.items[0];
    }

    // 2. Read authoritative product records and recompute prices server-side.
    const productIds = Array.from(new Set(data.items.map((i) => i.productId).filter(Boolean)));
    if (productIds.length === 0) {
      throw Object.assign(new Error("السلة فارغة"), { status: 400 });
    }
    const productPage = await admin.entities.Product.filter(
      { id: { $in: productIds } },
      { limit: 500, fields: ["id", "name", "active", "unit", "unitLabel", "step", "priceHalalas", "stock"] }
    );
    const productsById = Object.fromEntries(productPage.items.map((p) => [p.id, p]));

    const { errors, valid, pricedItems } = validateAndPriceItems(data.items, productsById);
    if (!valid) throw Object.assign(new Error("بيانات الطلب غير صحيحة"), { status: 400, details: errors });

    // 3. Authoritative store rules. Store open status, delivery fee and minimum order
    //    are resolved from saved StoreSettings BEFORE touching any stock.
    const settings = await readStoreSettings(admin);
    if (settings.isOpen === false) {
      throw Object.assign(
        new Error("المتجر مغلق حالياً ولا يستقبل طلبات جديدة"),
        { status: 409, code: "STORE_CLOSED" }
      );
    }
    const totals = computeOrderTotals(pricedItems, settings);
    if (!totals.meetsMinimum) {
      throw Object.assign(new Error(totals.error), { status: 400, code: "MIN_ORDER" });
    }

    // 4. Conditional atomic stock decrement per product. If any product cannot
    //    be decremented (insufficient stock / changed), compensate the ones
    //    already decremented and reject — no partial stock changes persist.
    const decremented = [];
    for (const item of pricedItems) {
      const product = productsById[item.productId];
      const stockBefore = Number.isFinite(product.stock) ? product.stock : 0;
      const res = await admin.entities.Product.updateMany(
        { id: item.productId, stock: { $gte: item.quantity } },
        { $inc: { stock: -item.quantity } }
      );
      if (res.updated !== 1) {
        for (const d of decremented) {
          await admin.entities.Product.updateMany({ id: d.productId }, { $inc: { stock: d.quantity } });
        }
        throw Object.assign(
          new Error(`الكمية المطلوبة من "${product.name}" غير متوفرة بالمخزون`),
          { status: 409, code: "INSUFFICIENT_STOCK" }
        );
      }
      decremented.push({
        productId: item.productId,
        quantity: item.quantity,
        stockBefore,
        stockAfter: stockBefore - item.quantity,
      });
    }

    // 5. Record stock-movement audit rows (best-effort; never block the order).
    try {
      const movements = decremented.map((d) =>
        buildMovement({
          productId: d.productId,
          type: MOVEMENT_TYPES.ORDER_DEDUCT,
          quantityChange: -d.quantity,
          stockBefore: d.stockBefore,
          stockAfter: d.stockAfter,
          reason: "طلب جديد",
          actor: "system",
          idempotencyKey: data.idempotencyKey,
        })
      );
      await admin.entities.StockMovement.bulkCreate(movements);
    } catch (e) {
      console.error("StockMovement bulkCreate failed:", e?.message);
    }

    // 6. Create the order. Status, items and every money field come from the
    //    server-built payload; nothing is taken from the request.
    const code = `FRESH-${Math.floor(1000 + Math.random() * 9000)}`;
    const now = new Date().toISOString();
    const timeline = ORDER_STATUSES.map((status) => ({
      status,
      label: STATUS_LABELS[status],
      done: status === "placed",
      at: status === "placed" ? now : null,
    }));

    let order;
    try {
      order = await admin.entities.Order.create(
        buildOrderPayload({ pricedItems, totals, input: data, code, timeline })
      );
    } catch (e) {
      // Order create failed after stock was deducted — compensate and fail.
      for (const d of decremented) {
        await admin.entities.Product.updateMany({ id: d.productId }, { $inc: { stock: d.quantity } });
      }
      throw Object.assign(new Error("تعذر حفظ الطلب"), { status: 500 });
    }

    return {
      id: order.id,
      code: order.code,
      status: order.status,
      items: order.items,
      subtotalHalalas: order.subtotalHalalas,
      deliveryFeeHalalas: order.deliveryFeeHalalas,
      totalHalalas: order.totalHalalas,
      stockDeducted: true,
    };
  });

// ---------------------------------------------------------------------------
// Admin: dashboard stats
// ---------------------------------------------------------------------------

export const adminDashboardStats = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async ({ context }) => {
    const b = context.getBase44();
    const [totalProducts, activeProducts, outOfStock, lowStock, ordersByStatus, salesAgg, outOfStockPage, lowStockPage] = await Promise.all([
      b.entities.Product.count({}),
      b.entities.Product.count({ active: true }),
      b.entities.Product.count({ stock: { $lte: 0 } }),
      b.entities.Product.count({ stock: { $gt: 0, $lte: 10 } }),
      b.entities.Order.aggregate({ groupBy: "status", sum: ["totalHalalas"] }),
      b.entities.Order.aggregate({ sum: ["totalHalalas"] }),
      b.entities.Product.filter({ stock: { $lte: 0 } }, { sort: "name", limit: 50, fields: ["name", "stock", "active"] }),
      b.entities.Product.filter({ stock: { $gt: 0, $lte: 10 } }, { sort: "stock", limit: 50, fields: ["name", "stock", "active"] }),
    ]);

    const statusCounts = Object.fromEntries(
      (ordersByStatus.rows || []).map((r) => [r.status, { count: r.count, total: r.sum_totalHalalas || 0 }])
    );
    const totalOrders = (ordersByStatus.rows || []).reduce((s, r) => s + r.count, 0);
    const totalSales = salesAgg.rows?.[0]?.sum_totalHalalas || 0;
    const newOrders = (statusCounts.placed?.count || 0) + (statusCounts.confirmed?.count || 0);
    const awaitingPrep = (statusCounts.confirmed?.count || 0) + (statusCounts.preparing?.count || 0);

    // Products approaching expiry (next 3 days).
    const today = new Date();
    const soon = new Date(today.getTime() + 3 * 86_400_000);
    const expiringPage = await b.entities.Product.filter(
      { expiryDate: { $gte: today.toISOString().slice(0, 10), $lte: soon.toISOString().slice(0, 10) } },
      { sort: "expiryDate", limit: 50, fields: ["name", "expiryDate", "stock"] }
    );

    return {
      products: {
        total: totalProducts,
        active: activeProducts,
        outOfStock,
        lowStock,
        outOfStockItems: outOfStockPage.items,
        lowStockItems: lowStockPage.items,
        expiringSoon: expiringPage.items,
      },
      orders: {
        total: totalOrders,
        totalSales,
        newOrders,
        awaitingPrep,
        byStatus: statusCounts,
      },
    };
  });

// ---------------------------------------------------------------------------
// Admin: products
// ---------------------------------------------------------------------------

const ProductInput = z.object({
  name: z.string().min(1).max(80),
  nameEn: z.string().max(80).optional(),
  categoryId: z.string().min(1),
  image: z.string().max(500).optional(),
  unit: z.enum(["kg", "piece", "bundle", "box"]),
  unitLabel: z.string().min(1).max(40),
  step: z.number().positive(),
  priceHalalas: z.number().int().positive(),
  stock: z.number().min(0),
  active: z.boolean().optional(),
  description: z.string().max(1000).optional(),
  tags: z.array(z.string()).optional(),
  expiryDate: z.string().optional(),
});

export const adminListProducts = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async ({ context }) => {
    const page = await context.getBase44().entities.Product.filter(
      {},
      { sort: "name", limit: 500 }
    );
    return page.items;
  });

export const adminCreateProduct = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(ProductInput)
  .handler(async ({ data, context }) => {
    const { errors, valid } = validateProduct(data);
    if (!valid) throw Object.assign(new Error("بيانات المنتج غير صحيحة"), { status: 400, details: errors });
    return context.getBase44().entities.Product.create({ ...data, active: data.active ?? true, tags: data.tags || [] });
  });

export const adminUpdateProduct = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(ProductInput.partial().extend({ id: z.string() }))
  .handler(async ({ data, context }) => {
    const { id, ...patch } = data;
    if (Object.keys(patch).length) {
      const { errors, valid } = validateProduct({ ...patch });
      if (!valid) throw Object.assign(new Error("بيانات المنتج غير صحيحة"), { status: 400, details: errors });
    }
    return context.getBase44().entities.Product.update(id, patch);
  });

export const adminDeleteProduct = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) => {
    await context.getBase44().entities.Product.delete(data.id);
    return { ok: true };
  });

// ---------------------------------------------------------------------------
// Admin: categories
// ---------------------------------------------------------------------------

const CategoryInput = z.object({
  name: z.string().min(1).max(60),
  emoji: z.string().max(10).optional(),
  active: z.boolean().optional(),
  sortOrder: z.number().optional(),
});

export const adminListCategories = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async ({ context }) => {
    const page = await context.getBase44().entities.Category.filter({}, { sort: "sortOrder", limit: 100 });
    return page.items;
  });

export const adminCreateCategory = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(CategoryInput)
  .handler(async ({ data, context }) =>
    context.getBase44().entities.Category.create({ ...data, active: data.active ?? true })
  );

export const adminUpdateCategory = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(CategoryInput.partial().extend({ id: z.string() }))
  .handler(async ({ data, context }) => {
    const { id, ...patch } = data;
    return context.getBase44().entities.Category.update(id, patch);
  });

export const adminDeleteCategory = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) => {
    await context.getBase44().entities.Category.delete(data.id);
    return { ok: true };
  });

// ---------------------------------------------------------------------------
// Admin: orders
// ---------------------------------------------------------------------------

export const adminListOrders = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async ({ context }) => {
    const page = await context.getBase44().entities.Order.filter({}, { sort: "-created_date", limit: 500 });
    return page.items;
  });

export const adminGetOrder = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) => {
    const b = context.getBase44();
    try {
      return await b.entities.Order.get(data.id);
    } catch (err) {
      if (err?.status === 404) return null;
      throw err;
    }
  });

const StatusInput = z.object({ id: z.string(), status: z.enum(ORDER_STATUSES) });

export const adminUpdateOrderStatus = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(StatusInput)
  .handler(async ({ data, context }) => {
    const b = context.getBase44();
    const admin = b.asServiceRole;
    const order = await b.entities.Order.get(data.id);
    if (!order) throw Object.assign(new Error("الطلب غير موجود"), { status: 404 });
    if (order.status === data.status) return order;
    if (isTerminalStatus(order.status)) {
      throw Object.assign(new Error("الطلب في حالة نهائية ولا يمكن تغييرها"), { status: 400, code: "TERMINAL" });
    }
    if (!isValidStatusTransition(order.status, data.status)) {
      throw Object.assign(new Error("انتقال غير صحيح للحالة"), { status: 400, code: "INVALID_TRANSITION" });
    }

    // Stock restoration on cancellation — at most once, only if inventory was
    // actually deducted for this order. Legacy orders (stockDeducted != true)
    // and already-restored orders do NOT increase stock. Repeated cancellation
    // is impossible because `cancelled` is terminal (transition guard above).
    let stockDeducted = order.stockDeducted === true;
    if (data.status === "cancelled" && canRestoreStock(order)) {
      const items = Array.isArray(order.items) ? order.items : [];
      for (const item of items) {
        if (!item?.productId || !Number.isFinite(item.quantity) || item.quantity <= 0) continue;
        let stockBefore = null;
        try {
          const p = await admin.entities.Product.get(item.productId);
          stockBefore = Number.isFinite(p?.stock) ? p.stock : null;
        } catch (_) { /* product may have been deleted */ }
        await admin.entities.Product.updateMany(
          { id: item.productId },
          { $inc: { stock: item.quantity } }
        );
        const stockAfter = stockBefore == null ? null : stockBefore + item.quantity;
        try {
          await admin.entities.StockMovement.create(
            buildMovement({
              productId: item.productId,
              orderId: order.id,
              type: MOVEMENT_TYPES.ORDER_RESTORE,
              quantityChange: item.quantity,
              stockBefore,
              stockAfter,
              reason: `إلغاء الطلب ${order.code || order.id}`,
              actor: context.user?.id || "admin",
            })
          );
        } catch (e) {
          console.error("restore movement failed:", e?.message);
        }
      }
      stockDeducted = false;
    }

    const now = new Date().toISOString();
    const timeline = (order.timeline || []).map((t) =>
      t.status === data.status ? { ...t, done: true, at: now } : t
    );
    return admin.entities.Order.update(data.id, { status: data.status, timeline, stockDeducted });
  });

// Admin: recent stock movements (audit trail). Admin-only by middleware AND
// by RLS (StockMovement read requires role=admin), so customers cannot read it.
export const adminListStockMovements = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async ({ context }) => {
    const page = await context.getBase44().entities.StockMovement.filter(
      {},
      { sort: "-created_date", limit: 50 }
    );
    return page.items;
  });

// ---------------------------------------------------------------------------
// Admin: promotions
// ---------------------------------------------------------------------------

const PromotionInput = z.object({
  title: z.string().min(1).max(80),
  subtitle: z.string().max(200).optional(),
  badge: z.string().max(40).optional(),
  image: z.string().max(500).optional(),
  discountPercent: z.number().min(0).max(100).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  active: z.boolean().optional(),
});

export const adminListPromotions = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async ({ context }) => {
    const page = await context.getBase44().entities.Promotion.filter({}, { sort: "-created_date", limit: 100 });
    return page.items;
  });

export const adminCreatePromotion = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(PromotionInput)
  .handler(async ({ data, context }) => {
    const { errors, valid } = validatePromotion(data);
    if (!valid) throw Object.assign(new Error("بيانات العرض غير صحيحة"), { status: 400, details: errors });
    return context.getBase44().entities.Promotion.create({ ...data, active: data.active ?? true });
  });

export const adminUpdatePromotion = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(PromotionInput.partial().extend({ id: z.string() }))
  .handler(async ({ data, context }) => {
    const { id, ...patch } = data;
    if (Object.keys(patch).length) {
      const { errors, valid } = validatePromotion({ ...patch });
      if (!valid) throw Object.assign(new Error("بيانات العرض غير صحيحة"), { status: 400, details: errors });
    }
    return context.getBase44().entities.Promotion.update(id, patch);
  });

export const adminDeletePromotion = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) => {
    await context.getBase44().entities.Promotion.delete(data.id);
    return { ok: true };
  });

// ---------------------------------------------------------------------------
// Store settings (public read; admin-only writes)
// ---------------------------------------------------------------------------

const StoreSettingsInput = z.object({
  storeName: z.string().min(1).max(60),
  logo: z.string().max(500).optional(),
  phone: z.string().max(40).optional(),
  email: z.string().max(120).optional(),
  addressLine: z.string().max(200).optional(),
  openingHours: z.string().max(120).optional(),
  isOpen: z.boolean().optional(),
  minOrderHalalas: z.number().int().min(0).max(1_000_000).optional(),
  deliveryFeeHalalas: z.number().int().min(0).max(1_000_000).optional(),
  freeDeliveryOverHalalas: z.number().int().min(0).max(1_000_000).optional(),
});

// The store configuration is a single record. Reads are open (the storefront
// may surface the store name/hours/isOpen); defaults fill in until an admin
// saves. Never returns anything privileged.
export const getStoreSettings = createServerFn({ method: "GET" }).handler(
  async ({ context }) => readStoreSettings(context.getBase44())
);

// Admin-only write. Authorization is enforced by the requireAdmin middleware
// (401 anonymous / 403 non-admin) AND by the entity's admin-only RLS rules —
// never by hiding the form in the UI. Re-validated server-side.
export const adminUpdateStoreSettings = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(StoreSettingsInput)
  .handler(async ({ data, context }) => {
    const { errors, valid } = validateStoreSettings(data);
    if (!valid) throw Object.assign(new Error("بيانات المتجر غير صحيحة"), { status: 400, details: errors });
    const b = context.getBase44();
    const page = await b.entities.StoreSettings.filter({}, { sort: "-updated_date", limit: 1 });
    const existing = page.items?.[0];
    const payload = { ...data, updatedBy: context.user?.id || "" };
    if (existing) return b.entities.StoreSettings.update(existing.id, payload);
    return b.entities.StoreSettings.create(payload);
  });

// Kept from the starter; harmless.
export const getServerInfo = createServerFn({ method: "GET" }).handler(async () => ({
  renderedAt: new Date().toISOString(),
}));