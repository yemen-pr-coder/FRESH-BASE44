import { createServerFn } from "@tanstack/react-start";
import { eq } from "drizzle-orm";
import { z } from "zod";
import {
  requireAdminPanel,
  requireAnyPermission,
  requirePermission,
  requireUser,
} from "@/lib/auth-middleware";
import {
  consumeAuthRateLimit,
  extractClientIp,
  hashPasswordScrypt,
  invalidateUserSessionCache,
} from "@/lib/session.server";
import { ALL_ROLES, isSuperAdminRole, PERMISSIONS } from "@/lib/rbac";
import {
  getPaymentGatewayStatus,
  initiateGatewayPayment,
} from "@/lib/payments/gateway.server";
import {
  getActiveProductById,
  getStoreEntities,
  getStoreSettingsRecord,
  hasPostgresDatabase,
  invalidateStorefrontCache,
  listActiveCategories,
  listActiveProducts,
  listActivePromotionsRecord,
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
import {
  buildFallbackTimeline,
  normalizeSaudiPhone,
  toCustomerOrderView,
} from "@/lib/orderHelpers";

import { isManagedStoragePath } from "@/lib/mediaUrl";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const SafeMediaUrl = z
  .string()
  .max(500)
  .refine(
    (val) => {
      const s = val.trim();
      if (!s) return true;
      if (isManagedStoragePath(s)) return true;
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
// Public storefront reads (PostgreSQL when configured, localStore fallback)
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
  const items = await listActivePromotionsRecord();

  const today = new Date();
  const inRange = items.find((p) => {
    const start = p.startDate ? new Date(p.startDate) : null;
    const end = p.endDate ? new Date(p.endDate) : null;
    if (start && today < start) return false;
    if (end && today > new Date(end.getTime() + 86_400_000)) return false;
    return true;
  });
  return inRange || items[0] || null;
});

export const listActivePromotions = createServerFn({ method: "GET" }).handler(async () =>
  (await listActivePromotionsRecord()).slice(0, 10),
);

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
    .transform((v) => normalizeSaudiPhone(v))
    .refine((v) => /^05\d{8}$/.test(v), "رقم الجوال السعودي غير صالح")
    .optional(),
  addressLabel: z.string().max(120).optional(),
  addressDetails: z.string().max(400).optional(),
  city: z.string().max(120).optional(),
  paymentMethodId: z.enum(["cash", "card", "applepay"]).optional(),
  notes: z.string().max(500).optional(),
  idempotencyKey: z.string().min(8).max(128).optional(),
});

async function placePostgresOrder(data, currentSessionUser = null) {
  const { getDb } = await import("@/lib/db/index.ts");
  const { roles, users } = await import("@/lib/db/schema.ts");
  const { placeOrderSecure, OrderServiceError } = await import(
    "@/lib/services/orderService.ts"
  );
  const db = getDb();

  let customerId = UUID_RE.test(String(currentSessionUser?.id || ""))
    ? currentSessionUser.id
    : null;

  if (!customerId) {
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
    customerId = guestUser.id;
  }

  try {
    const result = await placeOrderSecure(
      {
        customerId,
        idempotencyKey:
          data.idempotencyKey || `fresh-guest-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        items: data.items,
        customerName: data.customerName,
        customerPhone: data.customerPhone,
        addressLabel: data.addressLabel,
        addressDetails: data.addressDetails,
        city: data.city,
        paymentMethodId: data.paymentMethodId || "cash",
        notes: data.notes,
      },
      db,
    );

    const createdAtIso = result.order.createdAt
      ? new Date(result.order.createdAt).toISOString()
      : new Date().toISOString();
    const mapped = toCustomerOrderView({
      id: result.order.id,
      code: result.order.code || `FRESH-${result.order.id.slice(0, 6).toUpperCase()}`,
      status: result.order.status,
      items: result.items.map((it) => ({
        productId: it.productId,
        name: it.productName,
        unitLabel: it.unitLabel,
        quantity: Number(it.quantity),
        priceHalalas: it.unitPrice,
        lineTotalHalalas: Math.round(it.unitPrice * Number(it.quantity)),
      })),
      subtotalHalalas: result.totals.subtotalHalalas,
      deliveryFeeHalalas: result.totals.deliveryFeeHalalas,
      taxAmountHalalas: result.totals.taxAmountHalalas,
      totalHalalas: result.totals.totalAmountHalalas,
      customerName: result.order.customerName,
      customerPhone: result.order.customerPhone,
      addressLabel: result.order.addressLabel,
      addressDetails: result.order.addressDetails,
      city: result.order.city,
      paymentMethodId: result.order.paymentMethodId,
      paymentStatus: result.order.paymentStatus,
      notes: data.notes || "",
      created_date: createdAtIso,
      timeline: buildFallbackTimeline(result.order.status, createdAtIso),
    });
    return { ...mapped, stockDeducted: true };
  } catch (err) {
    if (err instanceof OrderServiceError) {
      throw Object.assign(new Error(err.message), { status: err.status, code: err.code });
    }
    throw err;
  }
}

export const placeOrder = createServerFn({ method: "POST" })
  .validator(OrderInput)
  .handler(async ({ data, context }) => {
    const ip = context?.request ? extractClientIp(context.request) : "unknown";
    const rate = await consumeAuthRateLimit("order_place", ip, 30, 60_000);
    if (!rate.allowed) {
      throw Object.assign(
        new Error(`تم تجاوز الحد المسموح لتقديم الطلبات. أعد المحاولة بعد ${rate.retryAfterSec} ثانية.`),
        { status: 429, code: "RATE_LIMITED" },
      );
    }

    const requestedPayment = data.paymentMethodId || "cash";
    if (requestedPayment !== "cash" && !getPaymentGatewayStatus().enabled) {
      throw Object.assign(
        new Error("الدفع الإلكتروني غير مفعّل بعد — يتوفر الدفع عند الاستلام فقط"),
        { status: 400, code: "PAYMENT_METHOD_UNAVAILABLE" },
      );
    }

    const productIds = Array.from(new Set(data.items.map((i) => i.productId).filter(Boolean)));
    if (productIds.length === 0) {
      throw Object.assign(new Error("السلة فارغة"), { status: 400 });
    }

    let sessionUser = null;
    try {
      sessionUser = await context.getStore().auth.me();
    } catch {
      sessionUser = null;
    }

    if (hasPostgresDatabase() && productIds.every((id) => UUID_RE.test(id))) {
      return placePostgresOrder(data, sessionUser);
    }

    const entities = getStoreEntities();

    if (data.idempotencyKey) {
      const existing = await entities.Order.filter(
        { idempotencyKey: data.idempotencyKey },
        { limit: 1 },
      );
      if (existing.items.length) {
        return { ...toCustomerOrderView(existing.items[0]), stockDeducted: true };
      }
    }

    const productPage = await entities.Product.filter(
      { id: { $in: productIds } },
      { limit: 500 },
    );
    const productsById = Object.fromEntries(productPage.items.map((p) => [p.id, p]));

    const { errors, valid, pricedItems } = validateAndPriceItems(data.items, productsById);
    if (!valid) {
      throw Object.assign(new Error("بيانات الطلب غير صحيحة"), { status: 400, details: errors });
    }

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

    try {
      const movements = decremented.map((d) =>
        buildMovement({
          productId: d.productId,
          type: MOVEMENT_TYPES.ORDER_DEDUCT,
          quantityChange: -d.quantity,
          stockBefore: d.stockBefore,
          stockAfter: d.stockAfter,
          reason: "طلب جديد",
          actor: sessionUser?.id || "system",
          idempotencyKey: data.idempotencyKey,
        }),
      );
      await entities.StockMovement.bulkCreate(movements);
    } catch (e) {
      console.error("StockMovement bulkCreate failed:", e?.message);
    }

    const code = `FRESH-${Math.floor(1000 + Math.random() * 9000)}`;
    const now = new Date().toISOString();
    const timeline = buildFallbackTimeline("placed", now);

    let order;
    try {
      order = await entities.Order.create(
        buildOrderPayload({
          pricedItems,
          totals,
          input: data,
          code,
          timeline,
          customerId: sessionUser?.id || null,
        }),
      );
    } catch {
      for (const d of decremented) {
        await entities.Product.updateMany({ id: d.productId }, { $inc: { stock: d.quantity } });
      }
      throw Object.assign(new Error("تعذر حفظ الطلب"), { status: 500 });
    }

    return {
      ...toCustomerOrderView(order),
      stockDeducted: true,
    };
  });

// ---------------------------------------------------------------------------
// Customer Order History & Verified Guest Tracking
// ---------------------------------------------------------------------------

export const listMyOrders = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const customerId = context.user?.id;
    if (!customerId) return [];

    if (hasPostgresDatabase() && UUID_RE.test(String(customerId))) {
      const { getPostgresSchemaReadiness, pgListCustomerOrders } = await import(
        "@/lib/server/pgStore.server.ts"
      );
      const readiness = await getPostgresSchemaReadiness();
      if (readiness.coreReady) {
        const rows = await pgListCustomerOrders(customerId);
        return rows.map(toCustomerOrderView);
      }
    }

    const page = await getStoreEntities().Order.filter(
      { customerId },
      { sort: "-created_date", limit: 100 },
    );
    return page.items.map(toCustomerOrderView);
  });

export const getMyOrder = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(IdParam)
  .handler(async ({ data, context }) => {
    const customerId = context.user?.id;
    const clean = String(data.id || "").trim();
    if (!customerId || !clean) return null;

    if (hasPostgresDatabase() && UUID_RE.test(String(customerId))) {
      const { getPostgresSchemaReadiness, pgGetCustomerOrder } = await import(
        "@/lib/server/pgStore.server.ts"
      );
      const readiness = await getPostgresSchemaReadiness();
      if (readiness.coreReady) {
        const found = await pgGetCustomerOrder(customerId, clean);
        return toCustomerOrderView(found);
      }
    }

    const page = await getStoreEntities().Order.filter({ customerId }, { limit: 100 });
    const upper = clean.toUpperCase();
    const match = page.items.find(
      (o) => o.id === clean || String(o.code || "").toUpperCase() === upper,
    );
    return toCustomerOrderView(match);
  });

async function findOrderByCodeAndPhone(code, rawPhone) {
  const cleanCode = String(code || "").trim().toUpperCase();
  const normalizedPhone = normalizeSaudiPhone(rawPhone);
  if (!cleanCode || !/^05\d{8}$/.test(normalizedPhone)) return null;

  if (hasPostgresDatabase()) {
    const { getPostgresSchemaReadiness, pgTrackGuestOrderByCodeAndPhone } = await import(
      "@/lib/server/pgStore.server.ts"
    );
    const readiness = await getPostgresSchemaReadiness();
    if (readiness.coreReady) {
      const found = await pgTrackGuestOrderByCodeAndPhone(
        cleanCode,
        normalizeSaudiPhone,
        normalizedPhone,
      );
      if (found) return toCustomerOrderView(found);
    }
  }

  const page = await getStoreEntities().Order.filter({}, { sort: "-created_date", limit: 500 });
  const match = page.items.find(
    (o) =>
      String(o.code || "").trim().toUpperCase() === cleanCode &&
      normalizeSaudiPhone(o.customerPhone) === normalizedPhone,
  );
  return toCustomerOrderView(match);
}

const GuestTrackInput = z.object({
  code: z.string().trim().min(4, "رمز الطلب مطلوب").max(32),
  phone: z
    .string()
    .trim()
    .transform((v) => normalizeSaudiPhone(v))
    .refine((v) => /^05\d{8}$/.test(v), "أدخل رقم جوال سعودي صحيح يبدأ بـ 05"),
});

export const trackCustomerOrder = createServerFn({ method: "POST" })
  .validator(GuestTrackInput)
  .handler(async ({ data, context }) => {
    const ip = extractClientIp(context.request);
    const rate = await consumeAuthRateLimit("order_track", ip, 25, 60_000);
    if (!rate.allowed) {
      throw Object.assign(
        new Error(`تم تجاوز الحد المسموح للبحث. أعد المحاولة بعد ${rate.retryAfterSec} ثانية.`),
        { status: 429, code: "RATE_LIMITED" },
      );
    }
    return findOrderByCodeAndPhone(data.code, data.phone);
  });

const GuestTrackBatchInput = z.object({
  refs: z
    .array(
      z.object({
        code: z.string().trim().min(4).max(32),
        phone: z
          .string()
          .trim()
          .transform((v) => normalizeSaudiPhone(v))
          .refine((v) => /^05\d{8}$/.test(v)),
      }),
    )
    .max(15),
});

export const trackGuestOrdersBatch = createServerFn({ method: "POST" })
  .validator(GuestTrackBatchInput)
  .handler(async ({ data, context }) => {
    if (!data.refs.length) return [];
    const ip = extractClientIp(context.request);
    const rate = await consumeAuthRateLimit("order_track_batch", ip, 25, 60_000);
    if (!rate.allowed) {
      throw Object.assign(
        new Error(`تم تجاوز الحد المسموح للتحديث. أعد المحاولة بعد ${rate.retryAfterSec} ثانية.`),
        { status: 429, code: "RATE_LIMITED" },
      );
    }
    const results = await Promise.all(
      data.refs.map((ref) => findOrderByCodeAndPhone(ref.code, ref.phone)),
    );
    return results.filter(Boolean);
  });

// ---------------------------------------------------------------------------
// Admin: dashboard stats & CRUD (strictly enforced via granular RBAC)
// ---------------------------------------------------------------------------

export const adminDashboardStats = createServerFn({ method: "GET" })
  .middleware([requirePermission(PERMISSIONS.ORDERS_VIEW)])
  .handler(async () => {
    if (hasPostgresDatabase()) {
      const { pgAdminDashboardStats } = await import("@/lib/server/pgStore.server.ts");
      return pgAdminDashboardStats();
    }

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

const VariantImagesSchema = z
  .object({
    kg: SafeMediaUrl.optional(),
    half_kg: SafeMediaUrl.optional(),
    box: SafeMediaUrl.optional(),
  })
  .optional();

const ProductInput = z.object({
  name: z.string().min(1).max(80),
  nameEn: z.string().max(80).optional(),
  categoryId: z.string().min(1).max(64),
  image: SafeMediaUrl.optional(),
  images: z.array(SafeMediaUrl).max(12).optional(),
  variantImages: VariantImagesSchema,
  unit: z.enum(["kg", "piece", "bundle", "box"]),
  unitLabel: z.string().min(1).max(40),
  minQty: z.number().positive().max(100).optional(),
  maxQty: z.number().positive().max(1000).optional(),
  step: z.number().positive().max(100),
  priceHalalas: z.number().int().positive().max(10_000_000),
  salePriceHalalas: z.number().int().positive().max(10_000_000).nullable().optional(),
  stock: z.number().min(0).max(1_000_000),
  active: z.boolean().optional(),
  description: z.string().max(1000).optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
  sortOrder: z.number().int().min(0).max(100_000).optional(),
  expiryDate: z.string().max(40).optional(),
});

export const adminListProducts = createServerFn({ method: "GET" })
  .middleware([requireAdminPanel])
  .handler(async () => {
    if (hasPostgresDatabase()) {
      const { pgListProducts } = await import("@/lib/server/pgStore.server.ts");
      return pgListProducts(false);
    }
    const page = await getStoreEntities().Product.filter({}, { sort: "name", limit: 500 });
    return page.items;
  });

export const adminCreateProduct = createServerFn({ method: "POST" })
  .middleware([requirePermission(PERMISSIONS.PRODUCTS_CREATE)])
  .validator(ProductInput)
  .handler(async ({ data, context }) => {
    const { errors, valid } = validateProduct(data);
    if (!valid) {
      throw Object.assign(new Error("بيانات المنتج غير صحيحة"), { status: 400, details: errors });
    }
    if (hasPostgresDatabase()) {
      const { pgAdminCreateProduct } = await import("@/lib/server/pgStore.server.ts");
      const created = await pgAdminCreateProduct(data, context.user?.id);
      invalidateStorefrontCache("products");
      return created;
    }
    const created = await getStoreEntities().Product.create({
      ...data,
      variantImages: data.variantImages || {},
      active: data.active ?? true,
      tags: data.tags || [],
    });
    invalidateStorefrontCache("products");
    return created;
  });

export const adminUpdateProduct = createServerFn({ method: "POST" })
  .middleware([requirePermission(PERMISSIONS.PRODUCTS_EDIT)])
  .validator(ProductInput.partial().extend({ id: z.string().min(1).max(128) }))
  .handler(async ({ data, context }) => {
    const { id, ...patch } = data;
    if (hasPostgresDatabase()) {
      const { pgAdminUpdateProduct, pgListProducts } = await import(
        "@/lib/server/pgStore.server.ts"
      );
      const existingList = await pgListProducts(false);
      const existing = existingList.find((p) => p.id === id);
      if (!existing) {
        throw Object.assign(new Error("المنتج غير موجود"), { status: 404 });
      }
      if (Object.keys(patch).length) {
        const merged = {
          ...existing,
          ...patch,
          variantImages: patch.variantImages
            ? { ...(existing.variantImages || {}), ...patch.variantImages }
            : existing.variantImages || {},
        };
        const { errors, valid } = validateProduct(merged);
        if (!valid) {
          throw Object.assign(new Error("بيانات المنتج غير صحيحة"), {
            status: 400,
            details: errors,
          });
        }
      }
      const updated = await pgAdminUpdateProduct(id, patch, context.user?.id);
      invalidateStorefrontCache("products");
      return updated;
    }

    const entities = getStoreEntities();
    if (Object.keys(patch).length) {
      const page = await entities.Product.filter({ id }, { limit: 1 });
      const existing = page.items?.[0];
      if (!existing) {
        throw Object.assign(new Error("المنتج غير موجود"), { status: 404 });
      }
      const merged = {
        ...existing,
        ...patch,
        variantImages: patch.variantImages
          ? { ...(existing.variantImages || {}), ...patch.variantImages }
          : existing.variantImages || {},
      };
      const { errors, valid } = validateProduct(merged);
      if (!valid) {
        throw Object.assign(new Error("بيانات المنتج غير صحيحة"), { status: 400, details: errors });
      }
    }
    const updated = await entities.Product.update(id, patch);
    invalidateStorefrontCache("products");
    return updated;
  });

export const adminDeleteProduct = createServerFn({ method: "POST" })
  .middleware([requirePermission(PERMISSIONS.PRODUCTS_DELETE)])
  .validator(IdParam)
  .handler(async ({ data, context }) => {
    if (hasPostgresDatabase()) {
      const { pgAdminDeleteProduct } = await import("@/lib/server/pgStore.server.ts");
      const result = await pgAdminDeleteProduct(data.id, context.user?.id);
      invalidateStorefrontCache("products");
      return result;
    }
    await getStoreEntities().Product.delete(data.id);
    invalidateStorefrontCache("products");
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
  .middleware([requireAdminPanel])
  .handler(async () => {
    if (hasPostgresDatabase()) {
      const { pgListCategories } = await import("@/lib/server/pgStore.server.ts");
      return pgListCategories(false);
    }
    const page = await getStoreEntities().Category.filter({}, { sort: "sortOrder", limit: 100 });
    return page.items;
  });

export const adminCreateCategory = createServerFn({ method: "POST" })
  .middleware([requirePermission(PERMISSIONS.PRODUCTS_EDIT)])
  .validator(CategoryInput)
  .handler(async ({ data, context }) => {
    if (hasPostgresDatabase()) {
      const { pgAdminCreateCategory } = await import("@/lib/server/pgStore.server.ts");
      const created = await pgAdminCreateCategory(data, context.user?.id);
      invalidateStorefrontCache("categories");
      return created;
    }
    const created = await getStoreEntities().Category.create({ ...data, active: data.active ?? true });
    invalidateStorefrontCache("categories");
    return created;
  });

export const adminUpdateCategory = createServerFn({ method: "POST" })
  .middleware([requirePermission(PERMISSIONS.PRODUCTS_EDIT)])
  .validator(CategoryInput.partial().extend({ id: z.string().min(1).max(128) }))
  .handler(async ({ data, context }) => {
    const { id, ...patch } = data;
    if (hasPostgresDatabase()) {
      const { pgAdminUpdateCategory } = await import("@/lib/server/pgStore.server.ts");
      const updated = await pgAdminUpdateCategory(id, patch, context.user?.id);
      invalidateStorefrontCache("categories");
      invalidateStorefrontCache("products");
      return updated;
    }
    const updated = await getStoreEntities().Category.update(id, patch);
    invalidateStorefrontCache("categories");
    invalidateStorefrontCache("products");
    return updated;
  });

export const adminDeleteCategory = createServerFn({ method: "POST" })
  .middleware([requirePermission(PERMISSIONS.PRODUCTS_DELETE)])
  .validator(IdParam)
  .handler(async ({ data, context }) => {
    if (hasPostgresDatabase()) {
      const { pgAdminDeleteCategory } = await import("@/lib/server/pgStore.server.ts");
      const result = await pgAdminDeleteCategory(data.id, context.user?.id);
      invalidateStorefrontCache("categories");
      invalidateStorefrontCache("products");
      return result;
    }
    await getStoreEntities().Category.delete(data.id);
    invalidateStorefrontCache("categories");
    invalidateStorefrontCache("products");
    return { ok: true };
  });

const AdminListOrdersInput = z
  .object({
    page: z.number().int().min(1).default(1),
    limit: z.number().int().min(1).max(100).default(20),
    status: z.string().max(32).optional(),
    search: z.string().max(120).optional(),
    customerId: z.string().max(128).optional(),
  })
  .optional();

export const adminListOrders = createServerFn({ method: "GET" })
  .middleware([requirePermission(PERMISSIONS.ORDERS_VIEW)])
  .validator((raw) => AdminListOrdersInput.parse(raw))
  .handler(async ({ data }) => {
    const page = data?.page ?? 1;
    const limit = data?.limit ?? 20;
    const status = data?.status;
    const search = data?.search;
    const customerId = data?.customerId;

    if (hasPostgresDatabase()) {
      const { pgAdminListOrders } = await import("@/lib/server/pgStore.server.ts");
      return pgAdminListOrders({ page, limit, status, search, customerId });
    }
    const allPage = await getStoreEntities().Order.filter({}, { sort: "-created_date", limit: 2000 });
    const cleanStatus = typeof status === "string" ? status.trim() : "";
    const cleanCustomer = typeof customerId === "string" ? customerId.trim() : "";
    const cleanSearch = typeof search === "string" ? search.trim().toLowerCase() : "";
    const filtered = allPage.items.filter((o) => {
      if (cleanStatus && cleanStatus !== "all" && o.status !== cleanStatus) return false;
      if (cleanCustomer && o.customerId !== cleanCustomer) return false;
      if (cleanSearch) {
        const hay = `${o.code || ""} ${o.customerName || ""} ${o.customerPhone || ""}`.toLowerCase();
        if (!hay.includes(cleanSearch)) return false;
      }
      return true;
    });
    const total = filtered.length;
    const totalPages = total === 0 ? 1 : Math.ceil(total / limit);
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;
    return {
      items: filtered.slice(start, start + limit),
      page: safePage,
      limit,
      total,
      totalPages,
    };
  });

export const adminGetOrder = createServerFn({ method: "GET" })
  .middleware([requirePermission(PERMISSIONS.ORDERS_VIEW)])
  .validator(IdParam)
  .handler(async ({ data }) => {
    if (hasPostgresDatabase()) {
      const { pgAdminGetOrder } = await import("@/lib/server/pgStore.server.ts");
      return pgAdminGetOrder(data.id);
    }
    try {
      return await getStoreEntities().Order.get(data.id);
    } catch (err) {
      if (err?.status === 404) return null;
      throw err;
    }
  });

const StatusInput = z.object({ id: z.string().min(1).max(128), status: z.enum(ORDER_STATUSES) });

export const adminUpdateOrderStatus = createServerFn({ method: "POST" })
  .middleware([requirePermission(PERMISSIONS.ORDERS_MANAGE)])
  .validator(StatusInput)
  .handler(async ({ data, context }) => {
    if (hasPostgresDatabase()) {
      const { pgAdminUpdateOrderStatus } = await import("@/lib/server/pgStore.server.ts");
      return pgAdminUpdateOrderStatus(data.id, data.status, context.user?.id);
    }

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
    const prevTimeline = Array.isArray(order.timeline) ? order.timeline : [];
    const hasStep = prevTimeline.some((t) => t.status === data.status);
    const timeline = hasStep
      ? prevTimeline.map((t) => (t.status === data.status ? { ...t, done: true, at: now } : t))
      : buildFallbackTimeline(data.status, order.created_date || now).map((t) =>
          t.status === data.status ? { ...t, done: true, at: now } : t,
        );
    const returnInspectionStatus =
      data.status === "returned"
        ? "inspection_pending"
        : order.returnInspectionStatus ?? null;
    return entities.Order.update(data.id, {
      status: data.status,
      timeline,
      stockDeducted,
      returnInspectionStatus,
    });
  });

const ReturnInspectionInput = z.object({
  id: z.string().min(1).max(128),
  decision: z.enum(["restock_approved", "damaged"]),
  note: z.string().max(400).optional(),
});

export const adminInspectReturnedOrder = createServerFn({ method: "POST" })
  .middleware([requirePermission(PERMISSIONS.INVENTORY_MANAGE)])
  .validator(ReturnInspectionInput)
  .handler(async ({ data, context }) => {
    if (hasPostgresDatabase()) {
      const { pgAdminInspectReturnedOrder } = await import("@/lib/server/pgStore.server.ts");
      return pgAdminInspectReturnedOrder(
        data.id,
        { decision: data.decision, note: data.note },
        context.user?.id,
      );
    }

    const entities = getStoreEntities();
    let order;
    try {
      order = await entities.Order.get(data.id);
    } catch {
      order = null;
    }
    if (!order) throw Object.assign(new Error("الطلب غير موجود"), { status: 404 });
    if (order.status !== "returned") {
      throw Object.assign(new Error("لا يمكن فحص مرتجع لطلب غير مرتجع"), { status: 400 });
    }
    if (
      order.returnInspectionStatus === "restock_approved" ||
      order.returnInspectionStatus === "damaged"
    ) {
      throw Object.assign(
        new Error("تم البت في فحص هذا المرتجع مسبقاً ولا يمكن تكرار الإجراء"),
        { status: 400, code: "RETURN_ALREADY_INSPECTED" },
      );
    }

    let stockDeducted = order.stockDeducted === true;
    const items = Array.isArray(order.items) ? order.items : [];
    const inspectedAt = new Date().toISOString();
    const cleanNote = data.note ? String(data.note).trim().slice(0, 400) : "";

    if (data.decision === "restock_approved") {
      if (!canRestoreStock(order)) {
        throw Object.assign(new Error("تمت استعادة مخزون هذا الطلب مسبقاً"), {
          status: 400,
          code: "STOCK_ALREADY_RESTORED",
        });
      }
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
        await entities.StockMovement.create(
          buildMovement({
            productId: item.productId,
            orderId: order.id,
            type: MOVEMENT_TYPES.ORDER_RESTORE,
            quantityChange: item.quantity,
            stockBefore,
            stockAfter,
            reason: `اعتماد فحص المرتجع وإعادته للمخزون القابل للبيع (${order.code || order.id})`,
            actor: context.user?.id || "warehouse",
          }),
        );
      }
      stockDeducted = false;
    }

    const updated = await entities.Order.update(data.id, {
      stockDeducted,
      returnInspectionStatus: data.decision,
      returnInspectedBy: context.user?.id || "warehouse",
      returnInspectedAt: inspectedAt,
      returnInspectionNotes: cleanNote,
    });

    await entities.AuditLog.create({
      userId: context.user?.id || "warehouse",
      action:
        data.decision === "restock_approved"
          ? "RETURN_RESTOCK_APPROVED"
          : "RETURN_DAMAGED_DISCARDED",
      entity: "orders",
      entityId: order.id,
      oldValues: {
        returnInspectionStatus: order.returnInspectionStatus ?? "inspection_pending",
        stockDeducted: order.stockDeducted,
      },
      newValues: {
        returnInspectionStatus: data.decision,
        stockDeducted,
        inspectedBy: context.user?.id || "warehouse",
        inspectedAt,
        note: cleanNote || null,
      },
      createdAt: inspectedAt,
    });

    return updated;
  });

const CodCollectionInput = z.object({
  id: z.string().min(1).max(128),
  collectedAmountHalalas: z.number().int().nonnegative().max(50_000_000).optional(),
  note: z.string().max(200).optional(),
});

export const adminRecordCodCollection = createServerFn({ method: "POST" })
  .middleware([
    requireAnyPermission([
      PERMISSIONS.ORDERS_MANAGE,
      PERMISSIONS.FINANCE_VIEW,
      PERMISSIONS.DELIVERY_MANAGE,
    ]),
  ])
  .validator(CodCollectionInput)
  .handler(async ({ data, context }) => {
    if (hasPostgresDatabase()) {
      const { pgAdminRecordCodCollection } = await import("@/lib/server/pgStore.server.ts");
      return pgAdminRecordCodCollection(
        data.id,
        { collectedAmountHalalas: data.collectedAmountHalalas, note: data.note },
        context.user?.id,
      );
    }

    const entities = getStoreEntities();
    let order;
    try {
      order = await entities.Order.get(data.id);
    } catch {
      order = null;
    }
    if (!order) throw Object.assign(new Error("الطلب غير موجود"), { status: 404 });
    if ((order.paymentMethodId || "cash") !== "cash") {
      throw Object.assign(new Error("هذا الطلب لا يستخدم الدفع عند الاستلام"), { status: 400 });
    }
    if (order.status === "cancelled" || order.status === "returned") {
      throw Object.assign(new Error("لا يمكن توثيق تحصيل طلب ملغي أو مرتجع"), { status: 400 });
    }

    const orderTotal = Number(order.totalHalalas ?? order.totalAmount ?? 0);
    if (
      data.collectedAmountHalalas !== undefined &&
      Number(data.collectedAmountHalalas) !== orderTotal
    ) {
      throw Object.assign(new Error("المبلغ المحصّل لا يطابق إجمالي الطلب"), { status: 400 });
    }

    if (order.paymentStatus === "paid") {
      return order;
    }

    const collectedAt = new Date().toISOString();
    const collectedBy = context.user?.id || "admin";
    const paymentRef = `COD-${order.code || order.id}`;
    const updated = await entities.Order.update(data.id, {
      paymentStatus: "paid",
      paymentProvider: "cod",
      paymentRef,
      codCollectedBy: collectedBy,
      codCollectedAt: collectedAt,
      codCollectedAmountHalalas: orderTotal,
    });

    await entities.AuditLog.create({
      userId: collectedBy,
      action: "COD_PAYMENT_COLLECTED",
      entity: "orders",
      entityId: order.id,
      oldValues: { paymentStatus: order.paymentStatus || "pending" },
      newValues: {
        paymentStatus: "paid",
        paymentProvider: "cod",
        paymentRef,
        collectedAmountHalalas: orderTotal,
        collectedBy,
        collectedAt,
        note: data.note ? String(data.note).trim() : null,
      },
      createdAt: collectedAt,
    });

    return updated;
  });

export const adminListStockMovements = createServerFn({ method: "GET" })
  .middleware([requireAdminPanel])
  .handler(async () => {
    if (hasPostgresDatabase()) {
      const { pgAdminListStockMovements } = await import("@/lib/server/pgStore.server.ts");
      return pgAdminListStockMovements();
    }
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
  productIds: z.array(z.string().min(1).max(128)).max(200).optional(),
});

export const adminListPromotions = createServerFn({ method: "GET" })
  .middleware([requireAdminPanel])
  .handler(async () => {
    if (hasPostgresDatabase()) {
      const { pgListPromotions } = await import("@/lib/server/pgStore.server.ts");
      return pgListPromotions(false);
    }
    const page = await getStoreEntities().Promotion.filter({}, { sort: "-created_date", limit: 100 });
    return page.items;
  });

export const adminCreatePromotion = createServerFn({ method: "POST" })
  .middleware([requirePermission(PERMISSIONS.PRODUCTS_EDIT)])
  .validator(PromotionInput)
  .handler(async ({ data, context }) => {
    const { errors, valid } = validatePromotion(data);
    if (!valid) {
      throw Object.assign(new Error("بيانات العرض غير صحيحة"), { status: 400, details: errors });
    }
    if (hasPostgresDatabase()) {
      const { pgAdminCreatePromotion } = await import("@/lib/server/pgStore.server.ts");
      const created = await pgAdminCreatePromotion(data, context.user?.id);
      invalidateStorefrontCache("promotions");
      return created;
    }
    const created = await getStoreEntities().Promotion.create({ ...data, active: data.active ?? true });
    invalidateStorefrontCache("promotions");
    return created;
  });

export const adminUpdatePromotion = createServerFn({ method: "POST" })
  .middleware([requirePermission(PERMISSIONS.PRODUCTS_EDIT)])
  .validator(PromotionInput.partial().extend({ id: z.string().min(1).max(128) }))
  .handler(async ({ data, context }) => {
    const { id, ...patch } = data;
    if (Object.keys(patch).length) {
      const { errors, valid } = validatePromotion({ title: "عرض", ...patch });
      if (!valid) {
        throw Object.assign(new Error("بيانات العرض غير صحيحة"), { status: 400, details: errors });
      }
    }
    if (hasPostgresDatabase()) {
      const { pgAdminUpdatePromotion } = await import("@/lib/server/pgStore.server.ts");
      const updated = await pgAdminUpdatePromotion(id, patch, context.user?.id);
      invalidateStorefrontCache("promotions");
      return updated;
    }
    const updated = await getStoreEntities().Promotion.update(id, patch);
    invalidateStorefrontCache("promotions");
    return updated;
  });

export const adminDeletePromotion = createServerFn({ method: "POST" })
  .middleware([requirePermission(PERMISSIONS.PRODUCTS_DELETE)])
  .validator(IdParam)
  .handler(async ({ data, context }) => {
    if (hasPostgresDatabase()) {
      const { pgAdminDeletePromotion } = await import("@/lib/server/pgStore.server.ts");
      const result = await pgAdminDeletePromotion(data.id, context.user?.id);
      invalidateStorefrontCache("promotions");
      return result;
    }
    await getStoreEntities().Promotion.delete(data.id);
    invalidateStorefrontCache("promotions");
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
  vatRate: z.number().min(0).max(1).optional(),
  minOrderHalalas: z.number().int().min(0).max(1_000_000).optional(),
  deliveryFeeHalalas: z.number().int().min(0).max(1_000_000).optional(),
  freeDeliveryOverHalalas: z.number().int().min(0).max(1_000_000).optional(),
});

export const getStoreSettings = createServerFn({ method: "GET" }).handler(
  async () => getStoreSettingsRecord(),
);

export const adminUpdateStoreSettings = createServerFn({ method: "POST" })
  .middleware([requirePermission(PERMISSIONS.SETTINGS_EDIT)])
  .validator(StoreSettingsInput)
  .handler(async ({ data, context }) => {
    const { errors, valid } = validateStoreSettings(data);
    if (!valid) {
      throw Object.assign(new Error("بيانات المتجر غير صحيحة"), { status: 400, details: errors });
    }
    if (hasPostgresDatabase()) {
      const { pgAdminUpdateStoreSettings } = await import("@/lib/server/pgStore.server.ts");
      const updated = await pgAdminUpdateStoreSettings(data, context.user?.id);
      invalidateStorefrontCache("storeSettings");
      return updated;
    }
    const entities = getStoreEntities();
    const page = await entities.StoreSettings.filter({}, { sort: "-updated_date", limit: 1 });
    const existing = page.items?.[0];
    const payload = { ...data, updatedBy: context.user?.id || "" };
    const updated = existing
      ? await entities.StoreSettings.update(existing.id, payload)
      : await entities.StoreSettings.create(payload);
    invalidateStorefrontCache("storeSettings");
    return updated;
  });

// ---------------------------------------------------------------------------
// Admin: User & RBAC Role Management (strictly users.manage + audit_logs)
// ---------------------------------------------------------------------------

export const adminListUsers = createServerFn({ method: "GET" })
  .middleware([requirePermission(PERMISSIONS.USERS_MANAGE)])
  .handler(async () => {
    if (hasPostgresDatabase()) {
      const { getDb } = await import("@/lib/db/index.ts");
      const { users } = await import("@/lib/db/schema.ts");
      const db = getDb();
      const rows = await db
        .select({
          id: users.id,
          email: users.email,
          role: users.role,
          isActive: users.isActive,
          createdAt: users.createdAt,
        })
        .from(users);
      return rows.map((r) => ({
        ...r,
        created_date: r.createdAt ? new Date(r.createdAt).toISOString() : undefined,
      }));
    }
    const page = await getStoreEntities().User.filter({}, { sort: "email", limit: 200 });
    return page.items.map(({ passwordHash: _omit, ...safe }) => safe);
  });

const CreateUserInput = z.object({
  email: z.string().email("البريد الإلكتروني غير صالح").max(255),
  password: z.string().min(8, "كلمة المرور يجب أن تكون 8 أحرف على الأقل").max(128),
  role: z.enum(ALL_ROLES),
});

export const adminCreateUser = createServerFn({ method: "POST" })
  .middleware([requirePermission(PERMISSIONS.USERS_MANAGE)])
  .validator(CreateUserInput)
  .handler(async ({ data, context }) => {
    const normalizedEmail = data.email.trim().toLowerCase();
    const passwordHash = hashPasswordScrypt(data.password);

    if (hasPostgresDatabase()) {
      const { getDb } = await import("@/lib/db/index.ts");
      const { roles, users } = await import("@/lib/db/schema.ts");
      const { recordAuditLog } = await import("@/lib/server/pgStore.server.ts");
      const db = getDb();

      return await db.transaction(async (tx) => {
        await tx.insert(roles).values({ name: data.role }).onConflictDoNothing({ target: roles.name });
        const existing = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, normalizedEmail))
          .limit(1);
        if (existing.length > 0) {
          throw Object.assign(new Error("البريد الإلكتروني مسجّل بالفعل"), { status: 409 });
        }
        const [created] = await tx
          .insert(users)
          .values({
            email: normalizedEmail,
            passwordHash,
            role: data.role,
            isActive: true,
          })
          .returning({
            id: users.id,
            email: users.email,
            role: users.role,
            isActive: users.isActive,
          });
        await recordAuditLog(tx, {
          userId: context.user?.id,
          action: "USER_CREATED",
          entity: "users",
          entityId: created.id,
          newValues: { email: created.email, role: created.role, isActive: created.isActive },
        });
        return created;
      });
    }

    const existingLocal = await getStoreEntities().User.filter({ email: normalizedEmail }, { limit: 1 });
    if (existingLocal.items.length > 0) {
      throw Object.assign(new Error("البريد الإلكتروني مسجّل بالفعل"), { status: 409 });
    }
    const created = await getStoreEntities().User.create({
      email: normalizedEmail,
      passwordHash,
      role: data.role,
      isActive: true,
    });
    const { passwordHash: _omit, ...safe } = created;
    return safe;
  });

const UpdateUserRoleInput = z.object({
  id: z.string().min(1).max(128),
  role: z.enum(ALL_ROLES),
  isActive: z.boolean().optional(),
});

export const adminUpdateUserRole = createServerFn({ method: "POST" })
  .middleware([requirePermission(PERMISSIONS.USERS_MANAGE)])
  .validator(UpdateUserRoleInput)
  .handler(async ({ data, context }) => {
    if (data.id === context.user?.id && !isSuperAdminRole(data.role)) {
      throw Object.assign(new Error("لا يمكن تخفيض صلاحية حسابك النشط"), { status: 400 });
    }
    if (data.id === context.user?.id && data.isActive === false) {
      throw Object.assign(new Error("لا يمكن تعطيل حسابك النشط"), { status: 400 });
    }
    if (hasPostgresDatabase() && UUID_RE.test(data.id)) {
      const { getDb } = await import("@/lib/db/index.ts");
      const { roles, users } = await import("@/lib/db/schema.ts");
      const { recordAuditLog } = await import("@/lib/server/pgStore.server.ts");
      const db = getDb();

      const updatedUser = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select({ id: users.id, email: users.email, role: users.role, isActive: users.isActive })
          .from(users)
          .where(eq(users.id, data.id))
          .limit(1);
        if (!existing) throw Object.assign(new Error("المستخدم غير موجود"), { status: 404 });

        await tx.insert(roles).values({ name: data.role }).onConflictDoNothing({ target: roles.name });

        const patch = { role: data.role, updatedAt: new Date() };
        if (typeof data.isActive === "boolean") patch.isActive = data.isActive;
        const [updated] = await tx
          .update(users)
          .set(patch)
          .where(eq(users.id, data.id))
          .returning({ id: users.id, email: users.email, role: users.role, isActive: users.isActive });

        await recordAuditLog(tx, {
          userId: context.user?.id,
          action: "USER_ROLE_UPDATED",
          entity: "users",
          entityId: data.id,
          oldValues: { role: existing.role, isActive: existing.isActive },
          newValues: { role: updated.role, isActive: updated.isActive },
        });

        return updated;
      });
      invalidateUserSessionCache(data.id);
      return updatedUser;
    }

    const patch = { role: data.role };
    if (typeof data.isActive === "boolean") patch.isActive = data.isActive;
    const result = await getStoreEntities().User.update(data.id, patch);
    invalidateUserSessionCache(data.id);
    return result;
  });

// ---------------------------------------------------------------------------
// Payment Gateway Capabilities (Moyasar / Tap — gated by PAYMENT_ENABLED=true)
// ---------------------------------------------------------------------------

export const getPaymentCapabilities = createServerFn({ method: "GET" }).handler(async () =>
  getPaymentGatewayStatus(),
);

const PaymentIntentInput = z.object({
  orderId: z.string().min(1).max(128),
  amountHalalas: z.number().int().positive().max(10_000_000),
  description: z.string().min(1).max(200),
  callbackUrl: SafeMediaUrl,
  customerEmail: z.string().email().max(120).optional(),
  customerPhone: z.string().max(20).optional(),
});

export const initiateOnlinePayment = createServerFn({ method: "POST" })
  .validator(PaymentIntentInput)
  .handler(async ({ data }) => initiateGatewayPayment(data));

export const adminGetHealthStatus = createServerFn({ method: "GET" })
  .middleware([requireAdminPanel])
  .handler(async () => {
    const { checkSupabaseStorageHealth } = await import("@/lib/supabaseStorage.server");
    const { sanitizeDbErrorMessage } = await import("@/lib/db/index.ts");

    let database;
    if (hasPostgresDatabase()) {
      const startedAt = Date.now();
      try {
        const { checkDatabaseConnection } = await import("@/lib/db/index.ts");
        const { getPostgresSchemaReadiness } = await import("@/lib/server/pgStore.server.ts");
        const dbHealth = await checkDatabaseConnection();
        const readiness = await getPostgresSchemaReadiness();
        database = readiness.coreReady
          ? {
              status: "healthy",
              configured: true,
              schemaReady: true,
              rateLimitsReady: readiness.rateLimitsReady,
              orderLifecycleMigrationReady: readiness.orderLifecycleMigrationReady,
              rateLimiterMode: readiness.rateLimitsReady ? "distributed_postgres" : "memory_fallback",
              mode: "postgresql",
              latencyMs: dbHealth.latencyMs,
              message: readiness.orderLifecycleMigrationReady
                ? "متصل بقاعدة بيانات PostgreSQL بنجاح والجداول والترحيلات محدثة (SELECT 1)."
                : "متصل بقاعدة بيانات PostgreSQL بنجاح، لكن الترحيل 0005 (فحص المرتجعات وتوثيق التحصيل) لم يُطبّق بعد.",
            }
          : {
              status: "degraded",
              configured: true,
              schemaReady: false,
              rateLimitsReady: readiness.rateLimitsReady,
              orderLifecycleMigrationReady: readiness.orderLifecycleMigrationReady,
              rateLimiterMode: readiness.rateLimitsReady ? "distributed_postgres" : "memory_fallback",
              mode: "postgresql-unmigrated",
              latencyMs: dbHealth.latencyMs,
              message: "متصل بقاعدة البيانات، لكن الجداول غير مهيأة بعد — شغّل npm run db:migrate && npm run seed.",
            };
      } catch (err) {
        database = {
          status: "unhealthy",
          configured: true,
          mode: "postgresql",
          rateLimitsReady: false,
          orderLifecycleMigrationReady: false,
          rateLimiterMode: "memory_fallback",
          latencyMs: Date.now() - startedAt,
          error: sanitizeDbErrorMessage(err),
          message: "فشل الاتصال بقاعدة بيانات PostgreSQL.",
        };
      }
    } else {
      database = {
        status: "degraded",
        configured: false,
        mode: "memory-fallback",
        rateLimitsReady: false,
        orderLifecycleMigrationReady: false,
        rateLimiterMode: "memory_fallback",
        message: "DATABASE_URL غير معيّن — يعمل المتجر مؤقتاً على مخزن الذاكرة.",
      };
    }

    const storage = await checkSupabaseStorageHealth();

    const paymentGateway = getPaymentGatewayStatus();
    const provider = paymentGateway.provider;
    const credentialsConfigured =
      provider === "moyasar"
        ? Boolean(process.env.MOYASAR_SECRET_KEY?.trim())
        : Boolean(process.env.TAP_SECRET_KEY?.trim());
    const webhookSecretConfigured =
      provider === "moyasar"
        ? Boolean(process.env.MOYASAR_WEBHOOK_SECRET?.trim())
        : Boolean(process.env.TAP_WEBHOOK_SECRET?.trim());

    const payment = {
      status: paymentGateway.enabled
        ? credentialsConfigured && webhookSecretConfigured
          ? "healthy"
          : "degraded"
        : "standby",
      enabled: paymentGateway.enabled,
      provider,
      kycRequired: paymentGateway.kycRequired,
      credentialsConfigured,
      webhookSecretConfigured,
      message: paymentGateway.enabled
        ? credentialsConfigured && webhookSecretConfigured
          ? `الدفع الإلكتروني مفعّل وجاهز عبر ${provider}.`
          : `PAYMENT_ENABLED=true لكن مفاتيح ${provider} غير مكتملة.`
        : "بانتظار استكمال التوثيق التجاري (KYC/KYB) — الدفع عند الاستلام فعّال.",
    };

    const overall =
      database.status === "unhealthy" || storage.status === "error"
        ? "incident"
        : database.status === "healthy" && storage.status === "ok"
          ? "healthy"
          : "degraded";

    return {
      overall,
      checkedAt: new Date().toISOString(),
      database,
      storage,
      payment,
    };
  });

export const getServerInfo = createServerFn({ method: "GET" }).handler(async () => ({
  renderedAt: new Date().toISOString(),
}));

// ---------------------------------------------------------------------------
// Extended Admin Modules (Customers, Reports, Audit Logs, Inventory Batches,
// User Delete/Logs, Backups, CSV Import/Export, Demo Orders Seeder)
// ---------------------------------------------------------------------------

export const adminListCustomers = createServerFn({ method: "GET" })
  .middleware([requirePermission(PERMISSIONS.ORDERS_VIEW)])
  .handler(async () => {
    if (hasPostgresDatabase()) {
      const { pgAdminListCustomers } = await import("@/lib/server/pgStore.server.ts");
      return pgAdminListCustomers();
    }
    const [usersPage, ordersPage] = await Promise.all([
      getStoreEntities().User.filter({ role: "customer" }, { limit: 500 }),
      getStoreEntities().Order.filter({}, { sort: "-created_date", limit: 2000 }),
    ]);
    return usersPage.items.map((u) => {
      const userOrders = ordersPage.items.filter((o) => o.customerId === u.id);
      const validOrders = userOrders.filter((o) => o.status !== "cancelled");
      return {
        id: u.id,
        email: u.email,
        name: userOrders[0]?.customerName || u.email.split("@")[0],
        phone: userOrders[0]?.customerPhone || "",
        city: userOrders[0]?.city || "",
        isActive: u.isActive !== false,
        ordersCount: userOrders.length,
        completedCount: userOrders.filter((o) => o.status === "delivered").length,
        totalSalesHalalas: validOrders.reduce((s, o) => s + Number(o.totalHalalas || o.totalAmount || 0), 0),
        lastOrderAt: userOrders[0]?.created_date || null,
        lastOrderCode: userOrders[0]?.code || null,
        createdAt: u.created_date || new Date().toISOString(),
      };
    });
  });

const ReportsInput = z
  .object({
    days: z.number().int().min(7).max(90).default(30),
  })
  .optional();

export const adminGetReports = createServerFn({ method: "GET" })
  .middleware([requirePermission(PERMISSIONS.ORDERS_VIEW)])
  .validator((raw) => ReportsInput.parse(raw))
  .handler(async ({ data }) => {
    const days = data?.days ?? 30;
    if (hasPostgresDatabase()) {
      const { pgAdminGetReports } = await import("@/lib/server/pgStore.server.ts");
      return pgAdminGetReports(days);
    }
    const [ordersPage, usersPage] = await Promise.all([
      getStoreEntities().Order.filter({}, { sort: "-created_date", limit: 2000 }),
      getStoreEntities().User.filter({ role: "customer" }, { limit: 500 }),
    ]);
    const valid = ordersPage.items.filter((o) => o.status !== "cancelled");
    const totalSalesHalalas = valid.reduce((s, o) => s + Number(o.totalHalalas || 0), 0);
    const today = new Date().toISOString().slice(0, 10);
    const dailySeries = Array.from({ length: days }, (_, idx) => {
      const d = new Date(Date.now() - (days - 1 - idx) * 86_400_000).toISOString().slice(0, 10);
      const dayOrders = valid.filter((o) => String(o.created_date || "").slice(0, 10) === d);
      return {
        date: d,
        salesHalalas: dayOrders.reduce((s, o) => s + Number(o.totalHalalas || 0), 0),
        ordersCount: dayOrders.length,
      };
    });
    return {
      days,
      summary: {
        todaySalesHalalas: valid
          .filter((o) => String(o.created_date || "").slice(0, 10) === today)
          .reduce((s, o) => s + Number(o.totalHalalas || 0), 0),
        weekSalesHalalas: totalSalesHalalas,
        monthSalesHalalas: totalSalesHalalas,
        totalSalesHalalas,
        todayOrders: ordersPage.items.filter((o) => String(o.created_date || "").slice(0, 10) === today).length,
        weekOrders: ordersPage.items.length,
        monthOrders: ordersPage.items.length,
        totalOrders: ordersPage.items.length,
        deliveredOrders: ordersPage.items.filter((o) => o.status === "delivered").length,
        cancelledOrders: ordersPage.items.filter((o) => o.status === "cancelled").length,
        activeCustomers: new Set(valid.map((o) => o.customerId).filter(Boolean)).size,
        totalCustomers: usersPage.items.length,
        conversionRate: 0,
      },
      dailySeries,
      topProducts: [],
      topCustomers: [],
    };
  });

const AuditLogsInput = z
  .object({
    page: z.number().int().min(1).default(1),
    limit: z.number().int().min(1).max(100).default(25),
    entity: z.string().max(80).optional(),
    action: z.string().max(100).optional(),
    userId: z.string().max(128).optional(),
    dateFrom: z.string().max(32).optional(),
    dateTo: z.string().max(32).optional(),
  })
  .optional();

export const adminListAuditLogs = createServerFn({ method: "GET" })
  .middleware([requirePermission(PERMISSIONS.SETTINGS_EDIT)])
  .validator((raw) => AuditLogsInput.parse(raw))
  .handler(async ({ data }) => {
    if (hasPostgresDatabase()) {
      const { pgAdminListAuditLogs } = await import("@/lib/server/pgStore.server.ts");
      return pgAdminListAuditLogs(data || {});
    }
    const page = data?.page ?? 1;
    const limit = data?.limit ?? 25;
    const logs = await getStoreEntities().AuditLog.filter({}, { sort: "-created_date", limit: 500 });
    return {
      items: logs.items.slice((page - 1) * limit, page * limit),
      total: logs.items.length,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(logs.items.length / limit)),
      filters: { entities: [], actions: [] },
    };
  });

const InventoryOverviewInput = z
  .object({
    page: z.number().int().min(1).default(1),
    limit: z.number().int().min(1).max(100).default(20),
    productId: z.string().max(128).optional(),
    type: z.string().max(64).optional(),
  })
  .optional();

export const adminListInventoryOverview = createServerFn({ method: "GET" })
  .middleware([requireAdminPanel])
  .validator((raw) => InventoryOverviewInput.parse(raw))
  .handler(async ({ data }) => {
    if (hasPostgresDatabase()) {
      const { pgAdminListInventoryOverview } = await import("@/lib/server/pgStore.server.ts");
      return pgAdminListInventoryOverview(data || {});
    }
    const page = data?.page ?? 1;
    const limit = data?.limit ?? 20;
    const [prods, batches, moves] = await Promise.all([
      getStoreEntities().Product.filter({}, { sort: "sortOrder", limit: 500 }),
      getStoreEntities().InventoryBatch.filter({}, { sort: "expiryDate", limit: 200 }),
      getStoreEntities().StockMovement.filter({}, { sort: "-created_date", limit: 500 }),
    ]);
    return {
      products: prods.items,
      batches: batches.items,
      movementsPage: {
        items: moves.items.slice((page - 1) * limit, page * limit),
        total: moves.items.length,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(moves.items.length / limit)),
      },
    };
  });

const AddInventoryBatchInput = z.object({
  productId: z.string().min(1).max(128),
  quantity: z.number().positive().max(100_000),
  expiryDate: z.string().min(8).max(32),
  costPriceHalalas: z.number().int().min(0).max(10_000_000).default(0),
  reason: z.string().max(200).optional(),
});

export const adminAddInventoryBatch = createServerFn({ method: "POST" })
  .middleware([requirePermission(PERMISSIONS.PRODUCTS_EDIT)])
  .validator(AddInventoryBatchInput)
  .handler(async ({ data, context }) => {
    if (hasPostgresDatabase()) {
      const { pgAdminAddInventoryBatch } = await import("@/lib/server/pgStore.server.ts");
      const batch = await pgAdminAddInventoryBatch(data, context.user?.id);
      invalidateStorefrontCache("products");
      return batch;
    }
    const entities = getStoreEntities();
    const product = await entities.Product.get(data.productId);
    const prevStock = Number(product.stock || 0);
    const nextStock = Number((prevStock + data.quantity).toFixed(3));
    const batch = await entities.InventoryBatch.create({
      productId: data.productId,
      quantity: data.quantity,
      expiryDate: data.expiryDate,
      costPriceHalalas: data.costPriceHalalas,
    });
    await entities.Product.update(data.productId, {
      stock: nextStock,
      expiryDate: data.expiryDate,
    });
    await entities.StockMovement.create(
      buildMovement({
        productId: data.productId,
        type: MOVEMENT_TYPES.PURCHASE_RECEIVE,
        quantityChange: data.quantity,
        stockBefore: prevStock,
        stockAfter: nextStock,
        reason: data.reason || `استلام دفعة (${data.expiryDate})`,
        actor: context.user?.id || "admin",
      }),
    );
    invalidateStorefrontCache("products");
    return { ...batch, stockAfter: nextStock };
  });

export const adminDeleteUser = createServerFn({ method: "POST" })
  .middleware([requirePermission(PERMISSIONS.USERS_MANAGE)])
  .validator(IdParam)
  .handler(async ({ data, context }) => {
    if (data.id === context.user?.id) {
      throw Object.assign(new Error("لا يمكن حذف حسابك النشط حالياً"), { status: 400 });
    }
    if (hasPostgresDatabase()) {
      const { pgAdminDeleteUser } = await import("@/lib/server/pgStore.server.ts");
      const result = await pgAdminDeleteUser(data.id, context.user?.id);
      invalidateUserSessionCache(data.id);
      return result;
    }
    await getStoreEntities().User.delete(data.id);
    invalidateUserSessionCache(data.id);
    return { ok: true };
  });

export const adminGetUserAuditLogs = createServerFn({ method: "GET" })
  .middleware([requirePermission(PERMISSIONS.USERS_MANAGE)])
  .validator(IdParam)
  .handler(async ({ data }) => {
    if (hasPostgresDatabase()) {
      const { pgAdminGetUserAuditLogs } = await import("@/lib/server/pgStore.server.ts");
      return pgAdminGetUserAuditLogs(data.id);
    }
    const page = await getStoreEntities().AuditLog.filter({}, { sort: "-created_date", limit: 100 });
    return page.items.filter((a) => a.userId === data.id || a.entityId === data.id);
  });

export const adminListBackups = createServerFn({ method: "GET" })
  .middleware([requirePermission(PERMISSIONS.SETTINGS_EDIT)])
  .handler(async () => {
    if (hasPostgresDatabase()) {
      const { pgAdminListBackups } = await import("@/lib/server/pgStore.server.ts");
      return pgAdminListBackups();
    }
    const page = await getStoreEntities().Backup.filter({}, { sort: "-created_date", limit: 25 });
    return page.items;
  });

export const adminTriggerBackup = createServerFn({ method: "POST" })
  .middleware([requirePermission(PERMISSIONS.SETTINGS_EDIT)])
  .handler(async ({ context }) => {
    if (hasPostgresDatabase()) {
      const { pgAdminTriggerManualBackup } = await import("@/lib/server/pgStore.server.ts");
      return pgAdminTriggerManualBackup(context.user?.id);
    }
    const now = new Date().toISOString();
    const productsList = await getStoreEntities().Product.list("sortOrder", 500);
    const ordersList = await getStoreEntities().Order.list("-created_date", 500);
    const snapshot = {
      schemaVersion: "1.0",
      createdAt: now,
      tables: { products: productsList, orders: ordersList },
    };
    const rec = await getStoreEntities().Backup.create({
      backupId: `local/fresh-backup-${Date.now()}.json`,
      type: "يدوي",
      actorEmail: context.user?.email || "admin",
      storageUploaded: false,
      counts: { products: productsList.length, orders: ordersList.length },
    });
    return {
      ...rec,
      snapshotJson: JSON.stringify(snapshot, null, 2),
    };
  });

export const adminExportProductsCsv = createServerFn({ method: "GET" })
  .middleware([requirePermission(PERMISSIONS.PRODUCTS_EDIT)])
  .handler(async () => {
    const { formatProductsCsv } = await import("@/lib/adminCsv");
    const items = hasPostgresDatabase()
      ? await (await import("@/lib/server/pgStore.server.ts")).pgListProducts(false)
      : (await getStoreEntities().Product.filter({}, { sort: "sortOrder", limit: 1000 })).items;
    return {
      filename: `fresh-products-${new Date().toISOString().slice(0, 10)}.csv`,
      csv: formatProductsCsv(items),
      count: items.length,
    };
  });

const ImportProductsCsvInput = z.object({
  csvText: z.string().min(1).max(2_000_000),
});

export const adminImportProductsCsv = createServerFn({ method: "POST" })
  .middleware([requirePermission(PERMISSIONS.PRODUCTS_EDIT)])
  .validator(ImportProductsCsvInput)
  .handler(async ({ data, context }) => {
    const { parseProductsCsv } = await import("@/lib/adminCsv");
    const parsed = parseProductsCsv(data.csvText);
    if (parsed.errors.length > 0 && parsed.rows.length === 0) {
      throw Object.assign(new Error(parsed.errors[0] || "ملف CSV غير صالح"), { status: 400 });
    }
    if (parsed.rows.length === 0) {
      throw Object.assign(new Error("لا توجد صفوف صالحة للاستيراد"), { status: 400 });
    }

    if (hasPostgresDatabase()) {
      const { pgAdminImportProductsCsv } = await import("@/lib/server/pgStore.server.ts");
      const res = await pgAdminImportProductsCsv(parsed.rows, context.user?.id);
      invalidateStorefrontCache("products");
      return { ...res, skippedErrors: parsed.errors };
    }

    const entities = getStoreEntities();
    let importedCount = 0;
    let updatedCount = 0;
    const existing = await entities.Product.list("sortOrder", 1000);
    const byName = new Map(existing.map((p) => [String(p.name || "").trim(), p.id]));
    for (const row of parsed.rows) {
      const id = byName.get(row.name.trim());
      if (id) {
        await entities.Product.update(id, row);
        updatedCount += 1;
      } else {
        await entities.Product.create(row);
        importedCount += 1;
      }
    }
    invalidateStorefrontCache("products");
    return { importedCount, updatedCount, skippedErrors: parsed.errors };
  });

export const adminSeedDemoOrders = createServerFn({ method: "POST" })
  .middleware([requirePermission(PERMISSIONS.ORDERS_MANAGE)])
  .handler(async ({ context }) => {
    if (hasPostgresDatabase()) {
      const { pgSeedDemoOrders } = await import("@/lib/server/pgStore.server.ts");
      return pgSeedDemoOrders(context.user?.id);
    }
    const productsList = await getStoreEntities().Product.list("sortOrder", 10);
    if (productsList.length === 0) {
      return { createdCount: 0, skippedCount: 0 };
    }
    const sample = productsList[0];
    await getStoreEntities().Order.create({
      code: `FRESH-${Math.floor(9000 + Math.random() * 900)}`,
      status: "placed",
      customerName: "سارة العتيبي",
      customerPhone: "0551122334",
      city: "الرياض",
      addressLabel: "حي النرجس",
      addressDetails: "طريق أنس بن مالك",
      items: [{ productId: sample.id, name: sample.name, unitLabel: sample.unitLabel, quantity: 2, priceHalalas: sample.priceHalalas }],
      totalHalalas: sample.priceHalalas * 2,
      paymentMethodId: "cash",
      paymentStatus: "pending",
    });
    return { createdCount: 1, skippedCount: 0 };
  });

const ContactMessageInput = z.object({
  name: z.string().trim().min(2, "الاسم الكامل مطلوب").max(120),
  phone: z
    .string()
    .trim()
    .max(32)
    .optional()
    .transform((v) => (v ? normalizeSaudiPhone(v) : ""))
    .refine((v) => !v || /^05\d{8}$/.test(v), "رقم الجوال السعودي غير صالح"),
  email: z
    .string()
    .trim()
    .max(160)
    .optional()
    .refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "البريد الإلكتروني غير صالح"),
  message: z.string().trim().min(5, "نص الرسالة قصير جداً").max(1000),
});

export const submitContactMessage = createServerFn({ method: "POST" })
  .validator(ContactMessageInput)
  .handler(async ({ data, context }) => {
    const ip = context?.request ? extractClientIp(context.request) : "unknown";
    const rate = await consumeAuthRateLimit("contact_message", ip, 10, 60_000);
    if (!rate.allowed) {
      throw Object.assign(
        new Error(`تم تجاوز الحد المسموح للإرسال. أعد المحاولة بعد ${rate.retryAfterSec} ثانية.`),
        { status: 429, code: "RATE_LIMITED" },
      );
    }

    let userId = null;
    try {
      const u = await context.getStore().auth.me();
      userId = u?.id || null;
    } catch {
      userId = null;
    }

    const referenceId = `MSG-${Date.now().toString(36).toUpperCase()}`;
    const payload = {
      name: data.name,
      hasPhone: Boolean(data.phone),
      phoneSuffix: data.phone ? data.phone.slice(-4) : null,
      email: data.email || null,
      messageLength: data.message.length,
      messagePreview: data.message.slice(0, 200),
    };

    if (hasPostgresDatabase()) {
      const { getDb } = await import("@/lib/db/index.ts");
      const { recordAuditLog } = await import("@/lib/server/pgStore.server.ts");
      await recordAuditLog(getDb(), {
        userId,
        action: "CONTACT_MESSAGE_SUBMITTED",
        entity: "contact_inquiries",
        entityId: referenceId,
        newValues: payload,
      });
    } else {
      await getStoreEntities().AuditLog.create({
        userId,
        action: "CONTACT_MESSAGE_SUBMITTED",
        entity: "contact_inquiries",
        entityId: referenceId,
        newValues: payload,
        createdAt: new Date().toISOString(),
      });
    }

    return { ok: true, referenceId };
  });