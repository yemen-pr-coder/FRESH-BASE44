import { createServerFn } from "@tanstack/react-start";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth-middleware";
import {
  getActiveProductById,
  getStoreEntities,
  getStoreSettingsRecord,
  hasPostgresDatabase,
  listActiveCategories,
  listActiveProducts,
} from "@/lib/storeRepo";
import {
  validateProduct,
  validatePromotion,
  validateStoreSettings,
  isValidStatusTransition,
  isTerminalStatus,
  ORDER_STATUSES,
} from "@/lib/adminValidation";
import {
  validateAndPriceItems,
  computeOrderTotals,
  buildOrderPayload,
  canRestoreStock,
  buildMovement,
  MOVEMENT_TYPES,
} from "@/lib/inventory";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const SafeMediaUrl = z
  .string()
  .max(500)
  .refine(
    (val) => {
      const s = val.trim();
      if (!s) return true;
      if (s.startsWith("/")) return !s.startsWith("//");
      try {
        const u = new URL(s);
        return u.protocol === "https:" || u.protocol === "http:";
      } catch {
        return false;
      }
    },
    { message: "رابط الصورة غير آمن" },
  );

const IdParam = z.object({ id: z.string().min(1).max(128) });

// ---------------------------------------------------------------------------
// Public storefront reads (served from PostgreSQL when configured, or localStore)
// ---------------------------------------------------------------------------

export const listStorefrontProducts = createServerFn({ method: "GET" }).handler(
  async () => listActiveProducts(),
);

export const getProduct = createServerFn({ method: "GET" })
  .validator(IdParam)
  .handler(async ({ data }) => getActiveProductById(data.id));

export const listCategories = createServerFn({ method: "GET" }).handler(
  async () => listActiveCategories(),
);

export const getActivePromotion = createServerFn({ method: "GET" }).handler(async () => {
  const entities = getStoreEntities();
  const page = await entities.Promotion.filter(
    { active: true },
    { sort: "-created_date", limit: 20 },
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
});

export const listActivePromotions = createServerFn({ method: "GET" }).handler(async () => {
  const entities = getStoreEntities();
  const page = await entities.Promotion.filter(
    { active: true },
    { sort: "-created_date", limit: 10 },
  );
  return page.items;
});

// ---------------------------------------------------------------------------
// Customer order placement (strict server-side pricing, stock lock, idempotency)
// ---------------------------------------------------------------------------

const OrderInput = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().min(1).max(64),
        quantity: z.number().positive().max(1000),
      }),
    )
    .min(1)
    .max(100),
  customerName: z.string().min(2).max(120).optional(),
  customerPhone: z
    .string()
    .regex(/^05\d{8}$/, "رقم الجوال السعودي غير صالح")
    .optional(),
  addressLabel: z.string().max(120).optional(),
  addressDetails: z.string().max(400).optional(),
  city: z.string().max(120).optional(),
  paymentMethodId: z.literal("cash").optional(),
  idempotencyKey: z.string().min(8).max(128).optional(),
});

const STATUS_LABELS = {
  placed: "تم الطلب",
  confirmed: "تأكيد الطلب",
  preparing: "قيد التجهيز",
  out_for_delivery: "خرج للتوصيل",
  delivered: "تم التوصيل",
  cancelled: "ملغي",
};

async function placePostgresOrder(data) {
  const { getDb } = await import("@/lib/db/index.ts");
  const { roles, users } = await import("@/lib/db/schema.ts");
  const { placeOrderSecure, OrderServiceError } = await import(
    "@/lib/services/orderService.ts"
  );
  const db = getDb();

  // Resolve active guest customer row inside PostgreSQL for guest checkout
  await db
    .insert(roles)
    .values({ name: "customer", description: "عميل المتجر" })
    .onConflictDoNothing({ target: roles.name });

  let [guestUser] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, "guest@fresh.sa"))
    .limit(1);

  if (!guestUser) {
    const { hashPasswordScrypt } = await import("@/lib/db/seed.ts");
    const { randomBytes } = await import("node:crypto");
    const [createdGuest] = await db
      .insert(users)
      .values({
        email: "guest@fresh.sa",
        passwordHash: hashPasswordScrypt(randomBytes(24).toString("hex")),
        role: "customer",
        isActive: true,
      })
      .returning({ id: users.id });
    guestUser = createdGuest;
  }

  try {
    const result = await placeOrderSecure(
      {
        customerId: guestUser.id,
        idempotencyKey:
          data.idempotencyKey || `fresh-guest-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        items: data.items,
      },
      db,
    );

    return {
      id: result.order.id,
      code: `FRESH-${result.order.id.slice(0, 6).toUpperCase()}`,
      status: result.order.status,
      items: result.items.map((it) => ({
        productId: it.productId,
        quantity: Number(it.quantity),
        priceHalalas: it.unitPrice,
        lineTotalHalalas: Math.round(it.unitPrice * Number(it.quantity)),
      })),
      subtotalHalalas: result.totals.subtotalHalalas,
      deliveryFeeHalalas: result.totals.deliveryFeeHalalas,
      taxAmountHalalas: result.totals.taxAmountHalalas,
      totalHalalas: result.totals.totalAmountHalalas,
      stockDeducted: true,
    };
  } catch (err) {
    if (err instanceof OrderServiceError) {
      throw Object.assign(new Error(err.message), { status: err.status, code: err.code });
    }
    throw err;
  }
}

export const placeOrder = createServerFn({ method: "POST" })
  .validator(OrderInput)
  .handler(async ({ data }) => {
    const productIds = Array.from(new Set(data.items.map((i) => i.productId).filter(Boolean)));
    if (productIds.length === 0) {
      throw Object.assign(new Error("السلة فارغة"), { status: 400 });
    }

    // Use atomic PostgreSQL FEFO transaction when DATABASE_URL and UUID product IDs are active
    if (hasPostgresDatabase() && productIds.every((id) => UUID_RE.test(id))) {
      return placePostgresOrder(data);
    }

    const entities = getStoreEntities();

    // 1. Idempotency check
    if (data.idempotencyKey) {
      const existing = await entities.Order.filter(
        { idempotencyKey: data.idempotencyKey },
        { limit: 1 },
      );
      if (existing.items.length) return existing.items[0];
    }

    // 2. Read authoritative product records and recompute prices server-side
    const productPage = await entities.Product.filter(
      { id: { $in: productIds } },
      { limit: 500 },
    );
    const productsById = Object.fromEntries(productPage.items.map((p) => [p.id, p]));

    const { errors, valid, pricedItems } = validateAndPriceItems(data.items, productsById);
    if (!valid) {
      throw Object.assign(new Error("بيانات الطلب غير صحيحة"), { status: 400, details: errors });
    }

    // 3. Authoritative store rules (open state, delivery fee, min order)
    const settings = await getStoreSettingsRecord();
    if (settings.isOpen === false) {
      throw Object.assign(
        new Error("المتجر مغلق حالياً ولا يستقبل طلبات جديدة"),
        { status: 409, code: "STORE_CLOSED" },
      );
    }
    const totals = computeOrderTotals(pricedItems, settings);
    if (!totals.meetsMinimum) {
      throw Object.assign(new Error(totals.error), { status: 400, code: "MIN_ORDER" });
    }

    // 4. Conditional atomic stock decrement with rollback compensation
    const decremented = [];
    for (const item of pricedItems) {
      const product = productsById[item.productId];
      const stockBefore = Number.isFinite(product.stock) ? product.stock : 0;
      const res = await entities.Product.updateMany(
        { id: item.productId, stock: { $gte: item.quantity } },
        { $inc: { stock: -item.quantity } },
      );
      if (res.updated !== 1) {
        for (const d of decremented) {
          await entities.Product.updateMany({ id: d.productId }, { $inc: { stock: d.quantity } });
        }
        throw Object.assign(
          new Error(`الكمية المطلوبة من "${product.name}" غير متوفرة بالمخزون`),
          { status: 409, code: "INSUFFICIENT_STOCK" },
        );
      }
      decremented.push({
        productId: item.productId,
        quantity: item.quantity,
        stockBefore,
        stockAfter: stockBefore - item.quantity,
      });
    }

    // 5. Stock movement audit rows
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
        }),
      );
      await entities.StockMovement.bulkCreate(movements);
    } catch (e) {
      console.error("StockMovement bulkCreate failed:", e?.message);
    }

    // 6. Create order strictly from server payload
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
      order = await entities.Order.create(
        buildOrderPayload({ pricedItems, totals, input: data, code, timeline }),
      );
    } catch {
      for (const d of decremented) {
        await entities.Product.updateMany({ id: d.productId }, { $inc: { stock: d.quantity } });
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
// Admin: dashboard stats & CRUD (strictly protected by requireAdmin)
// ---------------------------------------------------------------------------

export const adminDashboardStats = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    const entities = getStoreEntities();
    const [
      totalProducts,
      activeProducts,
      outOfStock,
      lowStock,
      ordersByStatus,
      salesAgg,
      outOfStockPage,
      lowStockPage,
    ] = await Promise.all([
      entities.Product.count({}),
      entities.Product.count({ active: true }),
      entities.Product.count({ stock: { $lte: 0 } }),
      entities.Product.count({ stock: { $gt: 0, $lte: 10 } }),
      entities.Order.aggregate({ groupBy: "status", sum: ["totalHalalas"] }),
      entities.Order.aggregate({ sum: ["totalHalalas"] }),
      entities.Product.filter({ stock: { $lte: 0 } }, { sort: "name", limit: 50 }),
      entities.Product.filter({ stock: { $gt: 0, $lte: 10 } }, { sort: "stock", limit: 50 }),
    ]);

    const statusCounts = Object.fromEntries(
      (ordersByStatus.rows || []).map((r) => [
        r.status,
        { count: r.count, total: r.sum_totalHalalas || 0 },
      ]),
    );
    const totalOrders = (ordersByStatus.rows || []).reduce((s, r) => s + r.count, 0);
    const totalSales = salesAgg.rows?.[0]?.sum_totalHalalas || 0;
    const newOrders = (statusCounts.placed?.count || 0) + (statusCounts.confirmed?.count || 0);
    const awaitingPrep = (statusCounts.confirmed?.count || 0) + (statusCounts.preparing?.count || 0);

    const today = new Date();
    const soon = new Date(today.getTime() + 3 * 86_400_000);
    const expiringPage = await entities.Product.filter(
      {
        expiryDate: {
          $gte: today.toISOString().slice(0, 10),
          $lte: soon.toISOString().slice(0, 10),
        },
      },
      { sort: "expiryDate", limit: 50 },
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

const ProductInput = z.object({
  name: z.string().min(1).max(80),
  nameEn: z.string().max(80).optional(),
  categoryId: z.string().min(1).max(64),
  image: SafeMediaUrl.optional(),
  unit: z.enum(["kg", "piece", "bundle", "box"]),
  unitLabel: z.string().min(1).max(40),
  step: z.number().positive().max(100),
  priceHalalas: z.number().int().positive().max(10_000_000),
  stock: z.number().min(0).max(1_000_000),
  active: z.boolean().optional(),
  description: z.string().max(1000).optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
  expiryDate: z.string().max(40).optional(),
});

export const adminListProducts = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    const page = await getStoreEntities().Product.filter({}, { sort: "name", limit: 500 });
    return page.items;
  });

export const adminCreateProduct = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(ProductInput)
  .handler(async ({ data }) => {
    const { errors, valid } = validateProduct(data);
    if (!valid) {
      throw Object.assign(new Error("بيانات المنتج غير صحيحة"), { status: 400, details: errors });
    }
    return getStoreEntities().Product.create({
      ...data,
      active: data.active ?? true,
      tags: data.tags || [],
    });
  });

export const adminUpdateProduct = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(ProductInput.partial().extend({ id: z.string().min(1).max(128) }))
  .handler(async ({ data }) => {
    const { id, ...patch } = data;
    if (Object.keys(patch).length) {
      const { errors, valid } = validateProduct({ ...patch });
      if (!valid) {
        throw Object.assign(new Error("بيانات المنتج غير صحيحة"), { status: 400, details: errors });
      }
    }
    return getStoreEntities().Product.update(id, patch);
  });

export const adminDeleteProduct = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(IdParam)
  .handler(async ({ data }) => {
    await getStoreEntities().Product.delete(data.id);
    return { ok: true };
  });

const CategoryInput = z.object({
  name: z.string().min(1).max(60),
  slug: z.string().min(1).max(60).optional(),
  emoji: z.string().max(10).optional(),
  active: z.boolean().optional(),
  sortOrder: z.number().min(0).max(1000).optional(),
});

export const adminListCategories = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    const page = await getStoreEntities().Category.filter({}, { sort: "sortOrder", limit: 100 });
    return page.items;
  });

export const adminCreateCategory = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(CategoryInput)
  .handler(async ({ data }) =>
    getStoreEntities().Category.create({ ...data, active: data.active ?? true }),
  );

export const adminUpdateCategory = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(CategoryInput.partial().extend({ id: z.string().min(1).max(128) }))
  .handler(async ({ data }) => {
    const { id, ...patch } = data;
    return getStoreEntities().Category.update(id, patch);
  });

export const adminDeleteCategory = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(IdParam)
  .handler(async ({ data }) => {
    await getStoreEntities().Category.delete(data.id);
    return { ok: true };
  });

export const adminListOrders = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    const page = await getStoreEntities().Order.filter({}, { sort: "-created_date", limit: 500 });
    return page.items;
  });

export const adminGetOrder = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .validator(IdParam)
  .handler(async ({ data }) => {
    try {
      return await getStoreEntities().Order.get(data.id);
    } catch (err) {
      if (err?.status === 404) return null;
      throw err;
    }
  });

const StatusInput = z.object({ id: z.string().min(1).max(128), status: z.enum(ORDER_STATUSES) });

export const adminUpdateOrderStatus = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(StatusInput)
  .handler(async ({ data, context }) => {
    const entities = getStoreEntities();
    const order = await entities.Order.get(data.id);
    if (!order) throw Object.assign(new Error("الطلب غير موجود"), { status: 404 });
    if (order.status === data.status) return order;
    if (isTerminalStatus(order.status)) {
      throw Object.assign(
        new Error("الطلب في حالة نهائية ولا يمكن تغييرها"),
        { status: 400, code: "TERMINAL" },
      );
    }
    if (!isValidStatusTransition(order.status, data.status)) {
      throw Object.assign(
        new Error("انتقال غير صحيح للحالة"),
        { status: 400, code: "INVALID_TRANSITION" },
      );
    }

    let stockDeducted = order.stockDeducted === true;
    if (data.status === "cancelled" && canRestoreStock(order)) {
      const items = Array.isArray(order.items) ? order.items : [];
      for (const item of items) {
        if (!item?.productId || !Number.isFinite(item.quantity) || item.quantity <= 0) continue;
        let stockBefore = null;
        try {
          const p = await entities.Product.get(item.productId);
          stockBefore = Number.isFinite(p?.stock) ? p.stock : null;
        } catch {
          /* product may have been deleted */
        }
        await entities.Product.updateMany(
          { id: item.productId },
          { $inc: { stock: item.quantity } },
        );
        const stockAfter = stockBefore == null ? null : stockBefore + item.quantity;
        try {
          await entities.StockMovement.create(
            buildMovement({
              productId: item.productId,
              orderId: order.id,
              type: MOVEMENT_TYPES.ORDER_RESTORE,
              quantityChange: item.quantity,
              stockBefore,
              stockAfter,
              reason: `إلغاء الطلب ${order.code || order.id}`,
              actor: context.user?.id || "admin",
            }),
          );
        } catch (e) {
          console.error("restore movement failed:", e?.message);
        }
      }
      stockDeducted = false;
    }

    const now = new Date().toISOString();
    const timeline = (order.timeline || []).map((t) =>
      t.status === data.status ? { ...t, done: true, at: now } : t,
    );
    return entities.Order.update(data.id, { status: data.status, timeline, stockDeducted });
  });

export const adminListStockMovements = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    const page = await getStoreEntities().StockMovement.filter(
      {},
      { sort: "-created_date", limit: 50 },
    );
    return page.items;
  });

const PromotionInput = z.object({
  title: z.string().min(1).max(80),
  subtitle: z.string().max(200).optional(),
  badge: z.string().max(40).optional(),
  image: SafeMediaUrl.optional(),
  discountPercent: z.number().min(0).max(100).optional(),
  startDate: z.string().max(40).optional(),
  endDate: z.string().max(40).optional(),
  active: z.boolean().optional(),
});

export const adminListPromotions = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    const page = await getStoreEntities().Promotion.filter({}, { sort: "-created_date", limit: 100 });
    return page.items;
  });

export const adminCreatePromotion = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(PromotionInput)
  .handler(async ({ data }) => {
    const { errors, valid } = validatePromotion(data);
    if (!valid) {
      throw Object.assign(new Error("بيانات العرض غير صحيحة"), { status: 400, details: errors });
    }
    return getStoreEntities().Promotion.create({ ...data, active: data.active ?? true });
  });

export const adminUpdatePromotion = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(PromotionInput.partial().extend({ id: z.string().min(1).max(128) }))
  .handler(async ({ data }) => {
    const { id, ...patch } = data;
    if (Object.keys(patch).length) {
      const { errors, valid } = validatePromotion({ ...patch });
      if (!valid) {
        throw Object.assign(new Error("بيانات العرض غير صحيحة"), { status: 400, details: errors });
      }
    }
    return getStoreEntities().Promotion.update(id, patch);
  });

export const adminDeletePromotion = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(IdParam)
  .handler(async ({ data }) => {
    await getStoreEntities().Promotion.delete(data.id);
    return { ok: true };
  });

const StoreSettingsInput = z.object({
  storeName: z.string().min(1).max(60),
  logo: SafeMediaUrl.optional(),
  phone: z.string().max(40).optional(),
  email: z.string().max(120).optional(),
  addressLine: z.string().max(200).optional(),
  openingHours: z.string().max(120).optional(),
  isOpen: z.boolean().optional(),
  minOrderHalalas: z.number().int().min(0).max(1_000_000).optional(),
  deliveryFeeHalalas: z.number().int().min(0).max(1_000_000).optional(),
  freeDeliveryOverHalalas: z.number().int().min(0).max(1_000_000).optional(),
});

export const getStoreSettings = createServerFn({ method: "GET" }).handler(
  async () => getStoreSettingsRecord(),
);

export const adminUpdateStoreSettings = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(StoreSettingsInput)
  .handler(async ({ data, context }) => {
    const { errors, valid } = validateStoreSettings(data);
    if (!valid) {
      throw Object.assign(new Error("بيانات المتجر غير صحيحة"), { status: 400, details: errors });
    }
    const entities = getStoreEntities();
    const page = await entities.StoreSettings.filter({}, { sort: "-updated_date", limit: 1 });
    const existing = page.items?.[0];
    const payload = { ...data, updatedBy: context.user?.id || "" };
    if (existing) return entities.StoreSettings.update(existing.id, payload);
    return entities.StoreSettings.create(payload);
  });

export const getServerInfo = createServerFn({ method: "GET" }).handler(async () => ({
  renderedAt: new Date().toISOString(),
}));