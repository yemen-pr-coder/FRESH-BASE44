import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import {
  getDb,
  getPgErrorCode,
  sanitizeDbErrorMessage,
  withTimeout,
  type Database,
} from "../db/index.ts";
import {
  auditLogs,
  categories,
  inventoryBatches,
  orderItems,
  orderStatusHistory,
  orders,
  paymentWebhookEvents,
  products,
  promotions,
  stockMovements,
  storeSettings,
} from "../db/schema.ts";
import { DEFAULT_STORE_SETTINGS, isTerminalStatus, isValidStatusTransition, ORDER_STATUSES } from "../adminValidation.js";
import { deleteMediaByUrls } from "../mediaStore.server.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const STATUS_LABELS: Record<string, string> = {
  placed: "تم الطلب",
  confirmed: "تأكيد الطلب",
  preparing: "قيد التجهيز",
  out_for_delivery: "خرج للتوصيل",
  delivered: "تم التوصيل",
  cancelled: "ملغي",
};

function toUuidOrNull(value: unknown): string | null {
  const s = String(value || "").trim();
  return UUID_RE.test(s) ? s : null;
}

function futureDateIso(daysFromNow = 30): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + daysFromNow);
  return date.toISOString().slice(0, 10);
}

function collectProductImageUrls(product: {
  image?: string | null;
  images?: unknown;
  variantImages?: unknown;
}): string[] {
  const urls: string[] = [];
  if (typeof product.image === "string" && product.image.trim()) {
    urls.push(product.image.trim());
  }
  if (Array.isArray(product.images)) {
    for (const u of product.images) {
      if (typeof u === "string" && u.trim()) urls.push(u.trim());
    }
  }
  if (product.variantImages && typeof product.variantImages === "object") {
    for (const u of Object.values(product.variantImages as Record<string, unknown>)) {
      if (typeof u === "string" && u.trim()) urls.push(u.trim());
    }
  }
  return Array.from(new Set(urls));
}

export async function recordAuditLog(
  executor: Pick<Database, "insert">,
  {
    userId,
    action,
    entity,
    entityId,
    oldValues = null,
    newValues = null,
  }: {
    userId?: unknown;
    action: string;
    entity: string;
    entityId: string;
    oldValues?: Record<string, unknown> | null;
    newValues?: Record<string, unknown> | null;
  },
): Promise<void> {
  await executor.insert(auditLogs).values({
    userId: toUuidOrNull(userId),
    action,
    entity,
    entityId: String(entityId),
    oldValues,
    newValues,
  });
}

function mapCategoryRow(row: typeof categories.$inferSelect) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    emoji: row.emoji || "🧺",
    active: row.isActive,
    sortOrder: row.sortOrder ?? 0,
    updated_date: row.updatedAt ? new Date(row.updatedAt).toISOString() : new Date().toISOString(),
  };
}

function mapProductRow(
  product: typeof products.$inferSelect,
  categorySlug: string | null,
  fallbackExpiry?: string | null,
) {
  const stockAvailable = Math.max(
    0,
    Number(product.stockActual || 0) - Number(product.stockReserved || 0),
  );
  return {
    id: product.id,
    name: product.name,
    nameEn: product.nameEn || "",
    categoryId: categorySlug || product.categoryId,
    categoryUuid: product.categoryId,
    image: product.image || "",
    images: Array.isArray(product.images) ? product.images : [],
    variantImages: product.variantImages || {},
    unit: product.unit || "kg",
    unitLabel: product.unitLabel || "الكيلو",
    minQty: Number(product.minQty || product.step || 0.5),
    maxQty: Number(product.maxQty || 50),
    step: Number(product.step || 0.5),
    priceHalalas: product.priceInHalalas,
    salePriceHalalas: product.salePriceInHalalas ?? null,
    stock: stockAvailable,
    stockActual: Number(product.stockActual || 0),
    stockReserved: Number(product.stockReserved || 0),
    active: product.isActive,
    description: product.description || "",
    tags: Array.isArray(product.tags) ? product.tags : [],
    sortOrder: product.sortOrder ?? 0,
    expiryDate: product.expiryDate || fallbackExpiry || "",
    updated_date: product.updatedAt
      ? new Date(product.updatedAt).toISOString()
      : new Date().toISOString(),
  };
}

function mapPromotionRow(row: typeof promotions.$inferSelect) {
  return {
    id: row.id,
    title: row.title,
    subtitle: row.subtitle || "",
    badge: row.badge || "عرض",
    image: row.image || "",
    discountPercent: row.discountPercent ?? 0,
    startDate: row.startDate || "",
    endDate: row.endDate || "",
    active: row.isActive,
    created_date: row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString(),
    updated_date: row.updatedAt ? new Date(row.updatedAt).toISOString() : new Date().toISOString(),
  };
}

function buildOrderTimeline(
  currentStatus: string,
  historyRows: Array<typeof orderStatusHistory.$inferSelect>,
) {
  const historyAt = new Map<string, string>();
  for (const h of historyRows) {
    historyAt.set(h.status, new Date(h.changedAt).toISOString());
  }
  const currentIdx = ORDER_STATUSES.indexOf(currentStatus);

  return (ORDER_STATUSES as string[])
    .filter((s: string) => s !== "cancelled" || currentStatus === "cancelled")
    .map((status: string, idx: number) => ({
      status,
      label: STATUS_LABELS[status] || status,
      done:
        historyAt.has(status) ||
        (currentStatus !== "cancelled" && currentIdx >= idx),
      at: historyAt.get(status) || null,
    }));
}

function mapOrderRow(
  order: typeof orders.$inferSelect,
  items: Array<typeof orderItems.$inferSelect>,
  historyRows: Array<typeof orderStatusHistory.$inferSelect>,
) {
  const computedSubtotal =
    order.subtotalHalalas > 0
      ? order.subtotalHalalas
      : items.reduce((s, it) => s + Math.round(it.unitPrice * Number(it.quantity)), 0);

  return {
    id: order.id,
    code: order.code || `FRESH-${order.id.slice(0, 6).toUpperCase()}`,
    customerId: order.customerId,
    customerName: order.customerName || "",
    customerPhone: order.customerPhone || "",
    addressLabel: order.addressLabel || "",
    addressDetails: order.addressDetails || "",
    city: order.city || "الرياض",
    status: order.status,
    subtotalHalalas: computedSubtotal,
    discountAmountHalalas: order.discountAmount ?? 0,
    deliveryFeeHalalas: order.deliveryFee,
    taxAmountHalalas: order.taxAmount,
    totalHalalas: order.totalAmount,
    paymentMethodId: order.paymentMethodId || "cash",
    paymentStatus: order.paymentStatus || "pending",
    paymentProvider: order.paymentProvider || null,
    paymentRef: order.paymentRef || null,
    notes: order.notes || "",
    stockDeducted: order.stockDeducted,
    idempotencyKey: order.idempotencyKey,
    created_date: order.createdAt ? new Date(order.createdAt).toISOString() : new Date().toISOString(),
    updated_date: order.updatedAt ? new Date(order.updatedAt).toISOString() : new Date().toISOString(),
    items: items.map((it) => ({
      id: it.id,
      productId: it.productId,
      name: it.productName || "منتج",
      unitLabel: it.unitLabel || "",
      quantity: Number(it.quantity),
      priceHalalas: it.unitPrice,
      lineTotalHalalas: Math.round(it.unitPrice * Number(it.quantity)),
    })),
    timeline: buildOrderTimeline(order.status, historyRows),
  };
}

async function resolveCategoryUuid(
  tx: Pick<Database, "select">,
  categoryIdOrSlug: string,
): Promise<string> {
  const value = String(categoryIdOrSlug || "").trim();
  if (!value) {
    throw Object.assign(new Error("الفئة مطلوبة"), { status: 400 });
  }
  const [byMatch] = await tx
    .select({ id: categories.id })
    .from(categories)
    .where(UUID_RE.test(value) ? eq(categories.id, value) : eq(categories.slug, value))
    .limit(1);

  if (!byMatch) {
    throw Object.assign(new Error(`الفئة غير موجودة: ${value}`), { status: 400 });
  }
  return byMatch.id;
}

/* -------------------------------------------------------------------------- */
/* Storefront & Settings Reads                                                */
/* -------------------------------------------------------------------------- */

const SCHEMA_CACHE_TTL_MS = 30_000;
let cachedSchemaState: {
  checkedAt: number;
  coreReady: boolean;
  promotionsReady: boolean;
  unreachable: boolean;
} | null = null;
let inFlightSchemaCheck: Promise<{
  coreReady: boolean;
  promotionsReady: boolean;
  unreachable: boolean;
}> | null = null;
let loggedUninitializedOnce = false;
let loggedSchemaDriftWarning = false;

export function resetPostgresSchemaCacheForTests(): void {
  cachedSchemaState = null;
  inFlightSchemaCheck = null;
  loggedUninitializedOnce = false;
  loggedSchemaDriftWarning = false;
}

export async function getPostgresSchemaReadiness(): Promise<{
  coreReady: boolean;
  promotionsReady: boolean;
  unreachable: boolean;
}> {
  const now = Date.now();
  if (cachedSchemaState && now - cachedSchemaState.checkedAt < SCHEMA_CACHE_TTL_MS) {
    return cachedSchemaState;
  }
  if (inFlightSchemaCheck) {
    return inFlightSchemaCheck;
  }

  inFlightSchemaCheck = (async () => {
    try {
      const db = getDb();
      const res = await withTimeout(
        db.execute(sql`
          SELECT
            to_regclass('public.categories') IS NOT NULL AS has_categories,
            to_regclass('public.products') IS NOT NULL AS has_products,
            to_regclass('public.store_settings') IS NOT NULL AS has_store_settings,
            to_regclass('public.promotions') IS NOT NULL AS has_promotions
        `),
        3000,
        "PostgreSQL schema readiness probe timed out after 3000ms",
      );
      const row = (Array.isArray(res) ? res[0] : (res as { rows?: unknown[] })?.rows?.[0]) as
        | Record<string, unknown>
        | undefined;

      const coreReady = Boolean(
        row?.has_categories && row?.has_products && row?.has_store_settings,
      );
      const promotionsReady = Boolean(row?.has_promotions);

      cachedSchemaState = {
        checkedAt: Date.now(),
        coreReady,
        promotionsReady,
        unreachable: false,
      };

      if (!coreReady && !loggedUninitializedOnce) {
        loggedUninitializedOnce = true;
        console.info(
          "[FRESH] PostgreSQL connected, but tables are not initialized yet (run `npm run db:migrate` && `npm run seed`). Serving preview store fallback.",
        );
      }

      return cachedSchemaState;
    } catch (err) {
      cachedSchemaState = {
        checkedAt: Date.now(),
        coreReady: false,
        promotionsReady: false,
        unreachable: true,
      };
      if (!loggedUninitializedOnce) {
        loggedUninitializedOnce = true;
        console.warn(
          "[FRESH] PostgreSQL unavailable; serving preview store fallback.",
          sanitizeDbErrorMessage(err),
        );
      }
      return cachedSchemaState;
    } finally {
      inFlightSchemaCheck = null;
    }
  })();

  return inFlightSchemaCheck;
}

function warnPendingMigrationOnce(context: string, err: unknown) {
  if (loggedSchemaDriftWarning) return;
  loggedSchemaDriftWarning = true;
  console.warn(
    `[pgStore] ${context}: PostgreSQL schema appears behind latest Drizzle migrations (run \`npm run db:migrate\`). Cause: ${sanitizeDbErrorMessage(err)}`,
  );
}

export async function pgListCategories(activeOnly = true) {
  const db = getDb();
  try {
    const rows = activeOnly
      ? await db
          .select()
          .from(categories)
          .where(eq(categories.isActive, true))
          .orderBy(asc(categories.sortOrder), asc(categories.name))
      : await db
          .select()
          .from(categories)
          .orderBy(asc(categories.sortOrder), asc(categories.name));
    return rows.map(mapCategoryRow);
  } catch (err) {
    if (getPgErrorCode(err) !== "42703") throw err;
    warnPendingMigrationOnce("categories", err);
    const legacyRows = activeOnly
      ? await db
          .select({
            id: categories.id,
            name: categories.name,
            slug: categories.slug,
            isActive: categories.isActive,
            createdAt: categories.createdAt,
          })
          .from(categories)
          .where(eq(categories.isActive, true))
          .orderBy(asc(categories.name))
      : await db
          .select({
            id: categories.id,
            name: categories.name,
            slug: categories.slug,
            isActive: categories.isActive,
            createdAt: categories.createdAt,
          })
          .from(categories)
          .orderBy(asc(categories.name));
    return legacyRows.map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      emoji: "🧺",
      active: row.isActive,
      sortOrder: 0,
      updated_date: row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString(),
    }));
  }
}

export async function pgListProducts(activeOnly = true) {
  const db = getDb();
  try {
    const rows = activeOnly
      ? await db
          .select({ product: products, categorySlug: categories.slug })
          .from(products)
          .leftJoin(categories, eq(products.categoryId, categories.id))
          .where(eq(products.isActive, true))
          .orderBy(asc(products.sortOrder), asc(products.name))
      : await db
          .select({ product: products, categorySlug: categories.slug })
          .from(products)
          .leftJoin(categories, eq(products.categoryId, categories.id))
          .orderBy(asc(products.sortOrder), asc(products.name));

    return rows.map(({ product, categorySlug }) => mapProductRow(product, categorySlug));
  } catch (err) {
    if (getPgErrorCode(err) !== "42703") throw err;
    warnPendingMigrationOnce("products", err);
    const legacySelect = {
      id: products.id,
      categoryId: products.categoryId,
      name: products.name,
      description: products.description,
      priceInHalalas: products.priceInHalalas,
      stockActual: products.stockActual,
      stockReserved: products.stockReserved,
      isActive: products.isActive,
      updatedAt: products.updatedAt,
      categorySlug: categories.slug,
    };
    const rows = activeOnly
      ? await db
          .select(legacySelect)
          .from(products)
          .leftJoin(categories, eq(products.categoryId, categories.id))
          .where(eq(products.isActive, true))
          .orderBy(asc(products.name))
      : await db
          .select(legacySelect)
          .from(products)
          .leftJoin(categories, eq(products.categoryId, categories.id))
          .orderBy(asc(products.name));

    return rows.map((row) => {
      const stockAvailable = Math.max(
        0,
        Number(row.stockActual || 0) - Number(row.stockReserved || 0),
      );
      return {
        id: row.id,
        name: row.name,
        nameEn: "",
        categoryId: row.categorySlug || row.categoryId,
        categoryUuid: row.categoryId,
        image: "",
        images: [],
        variantImages: {},
        unit: "kg",
        unitLabel: "الكيلو",
        minQty: 0.5,
        maxQty: 50,
        step: 0.5,
        priceHalalas: row.priceInHalalas,
        salePriceHalalas: null,
        stock: stockAvailable,
        stockActual: Number(row.stockActual || 0),
        stockReserved: Number(row.stockReserved || 0),
        active: row.isActive,
        description: row.description || "",
        tags: [],
        sortOrder: 0,
        expiryDate: "",
        updated_date: row.updatedAt
          ? new Date(row.updatedAt).toISOString()
          : new Date().toISOString(),
      };
    });
  }
}

export async function pgGetActiveProductById(id: string) {
  if (!UUID_RE.test(id)) return null;
  const db = getDb();
  try {
    const [row] = await db
      .select({ product: products, categorySlug: categories.slug })
      .from(products)
      .leftJoin(categories, eq(products.categoryId, categories.id))
      .where(eq(products.id, id))
      .limit(1);

    if (!row || !row.product.isActive) return null;
    return mapProductRow(row.product, row.categorySlug);
  } catch (err) {
    if (getPgErrorCode(err) !== "42703") throw err;
    warnPendingMigrationOnce("product", err);
    const list = await pgListProducts(true);
    return list.find((p) => p.id === id) || null;
  }
}

export async function pgGetStoreSettings() {
  const db = getDb();
  try {
    const [row] = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.id, 1))
      .limit(1);

    if (!row) return null;

    return {
      ...DEFAULT_STORE_SETTINGS,
      storeName: row.storeName || DEFAULT_STORE_SETTINGS.storeName,
      logo: row.logo || "",
      phone: row.phone || DEFAULT_STORE_SETTINGS.phone,
      email: row.email || DEFAULT_STORE_SETTINGS.email,
      addressLine: row.addressLine || DEFAULT_STORE_SETTINGS.addressLine,
      openingHours: row.openingHours || DEFAULT_STORE_SETTINGS.openingHours,
      isOpen: row.isOpen,
      minOrderHalalas: row.minOrderHalalas,
      deliveryFeeHalalas: row.deliveryFee,
      freeDeliveryOverHalalas: row.freeDeliveryOverHalalas,
      vatRate: Number(row.vatRate || 0.15),
      currency: row.currency || "SAR",
    };
  } catch (err) {
    if (getPgErrorCode(err) !== "42703") throw err;
    warnPendingMigrationOnce("store_settings", err);
    const [legacyRow] = await db
      .select({
        id: storeSettings.id,
        isOpen: storeSettings.isOpen,
        vatRate: storeSettings.vatRate,
        deliveryFee: storeSettings.deliveryFee,
        currency: storeSettings.currency,
      })
      .from(storeSettings)
      .where(eq(storeSettings.id, 1))
      .limit(1);
    if (!legacyRow) return null;
    return {
      ...DEFAULT_STORE_SETTINGS,
      isOpen: legacyRow.isOpen,
      deliveryFeeHalalas: legacyRow.deliveryFee,
      vatRate: Number(legacyRow.vatRate || 0.15),
      currency: legacyRow.currency || "SAR",
    };
  }
}

export async function pgListPromotions(activeOnly = false) {
  const db = getDb();
  try {
    const rows = activeOnly
      ? await db
          .select()
          .from(promotions)
          .where(eq(promotions.isActive, true))
          .orderBy(desc(promotions.createdAt))
          .limit(20)
      : await db.select().from(promotions).orderBy(desc(promotions.createdAt)).limit(100);
    return rows.map(mapPromotionRow);
  } catch (err) {
    const code = getPgErrorCode(err);
    if (code === "42P01" || code === "42703") {
      warnPendingMigrationOnce("promotions", err);
      return [];
    }
    throw err;
  }
}

/* -------------------------------------------------------------------------- */
/* Admin CRUD + Audit Logs + Stock Sync                                       */
/* -------------------------------------------------------------------------- */

export async function pgAdminCreateCategory(
  data: { name: string; slug?: string; emoji?: string; active?: boolean; sortOrder?: number },
  actorId?: unknown,
) {
  const db = getDb();
  const slug =
    (data.slug || data.name)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\u0600-\u06ff-]+/g, "-")
      .replace(/^-+|-+$/g, "") || `cat-${Date.now()}`;

  try {
    return await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(categories)
        .values({
          name: data.name.trim(),
          slug,
          emoji: data.emoji?.trim() || "🧺",
          sortOrder: Number.isFinite(data.sortOrder) ? Number(data.sortOrder) : 0,
          isActive: data.active ?? true,
        })
        .returning();

      await recordAuditLog(tx, {
        userId: actorId,
        action: "CATEGORY_CREATED",
        entity: "categories",
        entityId: created.id,
        newValues: { name: created.name, slug: created.slug, isActive: created.isActive },
      });

      return mapCategoryRow(created);
    });
  } catch (err) {
    const msg = sanitizeDbErrorMessage(err);
    if ((err as { code?: string })?.code === "23505" || msg.includes("23505")) {
      throw Object.assign(new Error("معرّف الفئة (slug) مستخدم مسبقاً"), { status: 409 });
    }
    throw Object.assign(new Error(msg), { status: 500 });
  }
}

export async function pgAdminUpdateCategory(
  id: string,
  patch: Partial<{ name: string; slug: string; emoji: string; active: boolean; sortOrder: number }>,
  actorId?: unknown,
) {
  if (!UUID_RE.test(id)) throw Object.assign(new Error("معرّف الفئة غير صالح"), { status: 400 });
  const db = getDb();

  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(categories).where(eq(categories.id, id)).limit(1);
    if (!existing) throw Object.assign(new Error("الفئة غير موجودة"), { status: 404 });

    const updates: Partial<typeof categories.$inferInsert> = { updatedAt: new Date() };
    if (patch.name !== undefined) updates.name = patch.name.trim();
    if (patch.slug !== undefined) updates.slug = patch.slug.trim().toLowerCase();
    if (patch.emoji !== undefined) updates.emoji = patch.emoji.trim() || "🧺";
    if (patch.active !== undefined) updates.isActive = patch.active;
    if (patch.sortOrder !== undefined) updates.sortOrder = Number(patch.sortOrder);

    const [updated] = await tx
      .update(categories)
      .set(updates)
      .where(eq(categories.id, id))
      .returning();

    await recordAuditLog(tx, {
      userId: actorId,
      action: "CATEGORY_UPDATED",
      entity: "categories",
      entityId: id,
      oldValues: { name: existing.name, slug: existing.slug, isActive: existing.isActive },
      newValues: { name: updated.name, slug: updated.slug, isActive: updated.isActive },
    });

    return mapCategoryRow(updated);
  });
}

export async function pgAdminDeleteCategory(id: string, actorId?: unknown) {
  if (!UUID_RE.test(id)) throw Object.assign(new Error("معرّف الفئة غير صالح"), { status: 400 });
  const db = getDb();

  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(categories).where(eq(categories.id, id)).limit(1);
    if (!existing) throw Object.assign(new Error("الفئة غير موجودة"), { status: 404 });

    const linkedProducts = await tx
      .select({ id: products.id })
      .from(products)
      .where(eq(products.categoryId, id))
      .limit(1);
    if (linkedProducts.length > 0) {
      throw Object.assign(new Error("لا يمكن حذف فئة تحتوي على منتجات مرتبطة"), { status: 409 });
    }

    await tx.delete(categories).where(eq(categories.id, id));
    await recordAuditLog(tx, {
      userId: actorId,
      action: "CATEGORY_DELETED",
      entity: "categories",
      entityId: id,
      oldValues: { name: existing.name, slug: existing.slug },
    });
    return { ok: true };
  });
}

export async function pgAdminCreateProduct(
  data: {
    name: string;
    nameEn?: string;
    categoryId: string;
    image?: string;
    images?: string[];
    variantImages?: Record<string, string>;
    unit: string;
    unitLabel: string;
    minQty?: number;
    maxQty?: number;
    step: number;
    priceHalalas: number;
    salePriceHalalas?: number | null;
    stock: number;
    active?: boolean;
    description?: string;
    tags?: string[];
    sortOrder?: number;
    expiryDate?: string;
  },
  actorId?: unknown,
) {
  const db = getDb();

  const createdResult = await db.transaction(async (tx) => {
    const resolvedCategoryId = await resolveCategoryUuid(tx, data.categoryId);
    const [catRow] = await tx
      .select({ slug: categories.slug })
      .from(categories)
      .where(eq(categories.id, resolvedCategoryId))
      .limit(1);

    const stockQty = Math.max(0, Number(data.stock || 0));
    const stockStr = stockQty.toFixed(3);
    const stepVal = Number(data.step || 0.5);
    const minQtyVal = Number(data.minQty ?? stepVal);
    const maxQtyVal = Number(data.maxQty ?? 50);
    const mainImage = String(data.image || "").trim();
    const gallery = Array.isArray(data.images) && data.images.length
      ? data.images
      : mainImage
        ? [mainImage]
        : [];
    const batchExpiry = data.expiryDate?.trim() || futureDateIso(30);

    const [created] = await tx
      .insert(products)
      .values({
        categoryId: resolvedCategoryId,
        name: data.name.trim(),
        nameEn: data.nameEn?.trim() || "",
        description: data.description?.trim() || "",
        priceInHalalas: Math.round(Number(data.priceHalalas)),
        salePriceInHalalas: data.salePriceHalalas ? Math.round(Number(data.salePriceHalalas)) : null,
        image: mainImage,
        images: gallery,
        variantImages: data.variantImages || {},
        unit: data.unit,
        unitLabel: data.unitLabel.trim(),
        minQty: minQtyVal.toFixed(3),
        maxQty: maxQtyVal.toFixed(3),
        step: stepVal.toFixed(3),
        tags: data.tags || [],
        sortOrder: Number.isFinite(data.sortOrder) ? Number(data.sortOrder) : 0,
        expiryDate: data.expiryDate?.trim() || null,
        stockActual: stockStr,
        stockReserved: "0.000",
        isActive: data.active ?? true,
      })
      .returning();

    if (stockQty > 0) {
      await tx.insert(inventoryBatches).values({
        productId: created.id,
        quantity: stockStr,
        expiryDate: batchExpiry,
        costPrice: Math.max(0, Math.round(created.priceInHalalas * 0.7)),
      });

      await tx.insert(stockMovements).values({
        productId: created.id,
        type: "admin_adjust",
        quantityChange: stockStr,
        stockBefore: "0.000",
        stockAfter: stockStr,
        reason: "إضافة منتج جديد",
        actor: String(actorId || "admin"),
      });
    }

    await recordAuditLog(tx, {
      userId: actorId,
      action: "PRODUCT_CREATED",
      entity: "products",
      entityId: created.id,
      newValues: {
        name: created.name,
        priceInHalalas: created.priceInHalalas,
        stockActual: created.stockActual,
        categoryId: created.categoryId,
      },
    });

    return mapProductRow(created, catRow?.slug || null);
  });

  return createdResult;
}

export async function pgAdminUpdateProduct(
  id: string,
  patch: Partial<{
    name: string;
    nameEn: string;
    categoryId: string;
    image: string;
    images: string[];
    variantImages: Record<string, string>;
    unit: string;
    unitLabel: string;
    minQty: number;
    maxQty: number;
    step: number;
    priceHalalas: number;
    salePriceHalalas: number | null;
    stock: number;
    active: boolean;
    description: string;
    tags: string[];
    sortOrder: number;
    expiryDate: string;
  }>,
  actorId?: unknown,
) {
  if (!UUID_RE.test(id)) throw Object.assign(new Error("معرّف المنتج غير صالح"), { status: 400 });
  const db = getDb();

  const { mapped, orphanUrls } = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(products)
      .where(eq(products.id, id))
      .for("update")
      .limit(1);

    if (!existing) throw Object.assign(new Error("المنتج غير موجود"), { status: 404 });

    const oldUrls = collectProductImageUrls(existing);
    const updates: Partial<typeof products.$inferInsert> = { updatedAt: new Date() };

    if (patch.categoryId !== undefined) {
      updates.categoryId = await resolveCategoryUuid(tx, patch.categoryId);
    }
    if (patch.name !== undefined) updates.name = patch.name.trim();
    if (patch.nameEn !== undefined) updates.nameEn = patch.nameEn.trim();
    if (patch.description !== undefined) updates.description = patch.description.trim();
    if (patch.priceHalalas !== undefined) {
      updates.priceInHalalas = Math.round(Number(patch.priceHalalas));
    }
    if (patch.salePriceHalalas !== undefined) {
      updates.salePriceInHalalas = patch.salePriceHalalas
        ? Math.round(Number(patch.salePriceHalalas))
        : null;
    }
    if (patch.image !== undefined) updates.image = patch.image.trim();
    if (patch.images !== undefined) updates.images = patch.images;
    if (patch.variantImages !== undefined) {
      updates.variantImages = {
        ...(existing.variantImages || {}),
        ...patch.variantImages,
      };
    }
    if (patch.unit !== undefined) updates.unit = patch.unit;
    if (patch.unitLabel !== undefined) updates.unitLabel = patch.unitLabel.trim();
    if (patch.minQty !== undefined) updates.minQty = Number(patch.minQty).toFixed(3);
    if (patch.maxQty !== undefined) updates.maxQty = Number(patch.maxQty).toFixed(3);
    if (patch.step !== undefined) updates.step = Number(patch.step).toFixed(3);
    if (patch.tags !== undefined) updates.tags = patch.tags;
    if (patch.sortOrder !== undefined) updates.sortOrder = Number(patch.sortOrder);
    if (patch.expiryDate !== undefined) {
      updates.expiryDate = patch.expiryDate?.trim() || null;
    }
    if (patch.active !== undefined) updates.isActive = patch.active;

    // Synchronize stock_actual + inventory_batches + stock_movements when admin updates stock
    if (patch.stock !== undefined && Number.isFinite(Number(patch.stock))) {
      const targetAvailable = Math.max(0, Number(patch.stock));
      const reserved = Number(existing.stockReserved || 0);
      const prevActual = Number(existing.stockActual || 0);
      const newActual = Math.round((targetAvailable + reserved) * 1000) / 1000;
      const delta = Math.round((newActual - prevActual) * 1000) / 1000;

      if (Math.abs(delta) > 1e-6) {
        updates.stockActual = newActual.toFixed(3);
        const batchExpiry = patch.expiryDate?.trim() || existing.expiryDate || futureDateIso(30);

        if (delta > 0) {
          await tx.insert(inventoryBatches).values({
            productId: id,
            quantity: delta.toFixed(3),
            expiryDate: batchExpiry,
            costPrice: Math.max(0, Math.round((updates.priceInHalalas ?? existing.priceInHalalas) * 0.7)),
          });
        } else {
          let toReduceMilli = Math.round(Math.abs(delta) * 1000);
          const activeBatches = await tx
            .select()
            .from(inventoryBatches)
            .where(eq(inventoryBatches.productId, id))
            .orderBy(asc(inventoryBatches.expiryDate), asc(inventoryBatches.createdAt))
            .for("update");

          for (const batch of activeBatches) {
            if (toReduceMilli <= 0) break;
            const batchMilli = Math.round(Number(batch.quantity) * 1000);
            if (batchMilli <= 0) continue;
            const takeMilli = Math.min(batchMilli, toReduceMilli);
            await tx
              .update(inventoryBatches)
              .set({ quantity: ((batchMilli - takeMilli) / 1000).toFixed(3) })
              .where(eq(inventoryBatches.id, batch.id));
            toReduceMilli -= takeMilli;
          }
        }

        await tx.insert(stockMovements).values({
          productId: id,
          type: "admin_adjust",
          quantityChange: delta.toFixed(3),
          stockBefore: prevActual.toFixed(3),
          stockAfter: newActual.toFixed(3),
          reason: "تعديل مخزون من لوحة الإدارة",
          actor: String(actorId || "admin"),
        });
      }
    }

    const [updated] = await tx
      .update(products)
      .set(updates)
      .where(eq(products.id, id))
      .returning();

    const [catRow] = await tx
      .select({ slug: categories.slug })
      .from(categories)
      .where(eq(categories.id, updated.categoryId))
      .limit(1);

    await recordAuditLog(tx, {
      userId: actorId,
      action: "PRODUCT_UPDATED",
      entity: "products",
      entityId: id,
      oldValues: {
        name: existing.name,
        priceInHalalas: existing.priceInHalalas,
        stockActual: existing.stockActual,
        isActive: existing.isActive,
      },
      newValues: {
        name: updated.name,
        priceInHalalas: updated.priceInHalalas,
        stockActual: updated.stockActual,
        isActive: updated.isActive,
      },
    });

    const nextUrls = new Set(collectProductImageUrls(updated));
    const removedUrls = oldUrls.filter((u) => !nextUrls.has(u));

    return {
      mapped: mapProductRow(updated, catRow?.slug || null),
      orphanUrls: removedUrls,
    };
  });

  if (orphanUrls.length > 0) {
    await deleteMediaByUrls(orphanUrls);
  }

  return mapped;
}

export async function pgAdminDeleteProduct(id: string, actorId?: unknown) {
  if (!UUID_RE.test(id)) throw Object.assign(new Error("معرّف المنتج غير صالح"), { status: 400 });
  const db = getDb();

  const orphanUrls = await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(products).where(eq(products.id, id)).limit(1);
    if (!existing) throw Object.assign(new Error("المنتج غير موجود"), { status: 404 });

    const orderedRef = await tx
      .select({ id: orderItems.id })
      .from(orderItems)
      .where(eq(orderItems.productId, id))
      .limit(1);
    if (orderedRef.length > 0) {
      throw Object.assign(
        new Error("لا يمكن حذف منتج مرتبط بطلبات سابقة؛ يمكنك إخفاؤه من المتجر بدلاً من ذلك"),
        { status: 409 },
      );
    }

    await tx.delete(products).where(eq(products.id, id));
    await recordAuditLog(tx, {
      userId: actorId,
      action: "PRODUCT_DELETED",
      entity: "products",
      entityId: id,
      oldValues: { name: existing.name, priceInHalalas: existing.priceInHalalas },
    });

    return collectProductImageUrls(existing);
  });

  if (orphanUrls.length > 0) {
    await deleteMediaByUrls(orphanUrls);
  }
  return { ok: true };
}

export interface AdminListOrdersOptions {
  page?: number;
  limit?: number;
  status?: string;
  search?: string;
}

export async function pgAdminListOrders(options: AdminListOrdersOptions = {}) {
  const db = getDb();
  const rawPage = Number(options.page);
  const rawLimit = Number(options.limit);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const limit =
    Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(100, Math.floor(rawLimit)) : 20;

  const conditions = [];
  const cleanStatus = typeof options.status === "string" ? options.status.trim() : "";
  if (cleanStatus && cleanStatus !== "all") {
    conditions.push(eq(orders.status, cleanStatus));
  }
  const cleanSearch = typeof options.search === "string" ? options.search.trim() : "";
  if (cleanSearch) {
    const pattern = `%${cleanSearch}%`;
    conditions.push(
      or(
        ilike(orders.code, pattern),
        ilike(orders.customerName, pattern),
        ilike(orders.customerPhone, pattern),
      )!,
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const countQuery = db.select({ total: sql<number>`count(*)::int` }).from(orders);
  const [countRow] = whereClause ? await countQuery.where(whereClause) : await countQuery;
  const total = Number(countRow?.total || 0);
  const totalPages = total === 0 ? 1 : Math.ceil(total / limit);
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * limit;

  const baseOrderQuery = db.select().from(orders);
  const filteredOrderQuery = whereClause ? baseOrderQuery.where(whereClause) : baseOrderQuery;
  const orderRows = await filteredOrderQuery
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .limit(limit)
    .offset(offset);

  if (orderRows.length === 0) {
    return { items: [], page: safePage, limit, total, totalPages };
  }

  const orderIds = orderRows.map((o) => o.id);
  const [itemRows, historyRows] = await Promise.all([
    db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds)),
    db
      .select()
      .from(orderStatusHistory)
      .where(inArray(orderStatusHistory.orderId, orderIds))
      .orderBy(asc(orderStatusHistory.changedAt)),
  ]);

  const itemsByOrder = new Map<string, Array<typeof orderItems.$inferSelect>>();
  for (const it of itemRows) {
    const arr = itemsByOrder.get(it.orderId) || [];
    arr.push(it);
    itemsByOrder.set(it.orderId, arr);
  }

  const historyByOrder = new Map<string, Array<typeof orderStatusHistory.$inferSelect>>();
  for (const h of historyRows) {
    const arr = historyByOrder.get(h.orderId) || [];
    arr.push(h);
    historyByOrder.set(h.orderId, arr);
  }

  return {
    items: orderRows.map((o) =>
      mapOrderRow(o, itemsByOrder.get(o.id) || [], historyByOrder.get(o.id) || []),
    ),
    page: safePage,
    limit,
    total,
    totalPages,
  };
}

export async function pgAdminGetOrder(idOrCode: string) {
  const db = getDb();
  const [order] = await db
    .select()
    .from(orders)
    .where(UUID_RE.test(idOrCode) ? eq(orders.id, idOrCode) : eq(orders.code, idOrCode))
    .limit(1);

  if (!order) return null;

  const [items, historyRows] = await Promise.all([
    db.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
    db
      .select()
      .from(orderStatusHistory)
      .where(eq(orderStatusHistory.orderId, order.id))
      .orderBy(asc(orderStatusHistory.changedAt)),
  ]);

  return mapOrderRow(order, items, historyRows);
}

async function hydrateOrderRows(db: Database, orderRows: Array<typeof orders.$inferSelect>) {
  if (orderRows.length === 0) return [];
  const orderIds = orderRows.map((o) => o.id);
  const [itemRows, historyRows] = await Promise.all([
    db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds)),
    db
      .select()
      .from(orderStatusHistory)
      .where(inArray(orderStatusHistory.orderId, orderIds))
      .orderBy(asc(orderStatusHistory.changedAt)),
  ]);

  const itemsByOrder = new Map<string, Array<typeof orderItems.$inferSelect>>();
  for (const it of itemRows) {
    const arr = itemsByOrder.get(it.orderId) || [];
    arr.push(it);
    itemsByOrder.set(it.orderId, arr);
  }

  const historyByOrder = new Map<string, Array<typeof orderStatusHistory.$inferSelect>>();
  for (const h of historyRows) {
    const arr = historyByOrder.get(h.orderId) || [];
    arr.push(h);
    historyByOrder.set(h.orderId, arr);
  }

  return orderRows.map((o) =>
    mapOrderRow(o, itemsByOrder.get(o.id) || [], historyByOrder.get(o.id) || []),
  );
}

export async function pgListCustomerOrders(customerId: string) {
  if (!UUID_RE.test(String(customerId || ""))) return [];
  const db = getDb();
  const orderRows = await db
    .select()
    .from(orders)
    .where(eq(orders.customerId, customerId))
    .orderBy(desc(orders.createdAt))
    .limit(100);
  return hydrateOrderRows(db, orderRows);
}

export async function pgGetCustomerOrder(customerId: string, idOrCode: string) {
  if (!UUID_RE.test(String(customerId || ""))) return null;
  const clean = String(idOrCode || "").trim();
  if (!clean) return null;
  const db = getDb();
  const matchCondition = UUID_RE.test(clean)
    ? eq(orders.id, clean)
    : eq(orders.code, clean.toUpperCase());

  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.customerId, customerId), matchCondition))
    .limit(1);

  if (!order) return null;
  const rows = await hydrateOrderRows(db, [order]);
  return rows[0] || null;
}

export async function pgTrackGuestOrderByCodeAndPhone(
  code: string,
  normalizePhoneFn: (raw: string) => string,
  normalizedTargetPhone: string,
) {
  const cleanCode = String(code || "").trim().toUpperCase();
  if (!cleanCode || !normalizedTargetPhone) return null;
  const db = getDb();
  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.code, cleanCode))
    .limit(1);

  if (!order) return null;
  if (normalizePhoneFn(order.customerPhone) !== normalizedTargetPhone) return null;

  const rows = await hydrateOrderRows(db, [order]);
  return rows[0] || null;
}

export async function pgAdminUpdateOrderStatus(
  id: string,
  nextStatus: string,
  actorId?: unknown,
) {
  if (!UUID_RE.test(id)) throw Object.assign(new Error("معرّف الطلب غير صالح"), { status: 400 });
  const db = getDb();

  return db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(orders)
      .where(eq(orders.id, id))
      .for("update")
      .limit(1);

    if (!order) throw Object.assign(new Error("الطلب غير موجود"), { status: 404 });

    const items = await tx
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id));

    if (order.status === nextStatus) {
      const hist = await tx
        .select()
        .from(orderStatusHistory)
        .where(eq(orderStatusHistory.orderId, order.id))
        .orderBy(asc(orderStatusHistory.changedAt));
      return mapOrderRow(order, items, hist);
    }

    if (isTerminalStatus(order.status)) {
      throw Object.assign(new Error("الطلب في حالة نهائية ولا يمكن تغييرها"), {
        status: 400,
        code: "TERMINAL",
      });
    }

    if (!isValidStatusTransition(order.status, nextStatus)) {
      throw Object.assign(new Error("انتقال غير صحيح للحالة"), {
        status: 400,
        code: "INVALID_TRANSITION",
      });
    }

    let stockDeducted = order.stockDeducted;
    if (nextStatus === "cancelled" && order.stockDeducted) {
      for (const item of items) {
        const qtyNum = Number(item.quantity);
        if (!Number.isFinite(qtyNum) || qtyNum <= 0) continue;

        const [lockedProduct] = await tx
          .select()
          .from(products)
          .where(eq(products.id, item.productId))
          .for("update")
          .limit(1);

        if (!lockedProduct) continue;

        const prevActual = Number(lockedProduct.stockActual || 0);
        const qtyStr = qtyNum.toFixed(3);
        const [updatedProd] = await tx
          .update(products)
          .set({
            stockActual: sql`${products.stockActual} + ${qtyStr}::numeric`,
            updatedAt: new Date(),
          })
          .where(eq(products.id, item.productId))
          .returning({ stockActual: products.stockActual });

        // Restore into a valid non-expired batch so FEFO stays aligned with stock_actual
        await tx.insert(inventoryBatches).values({
          productId: item.productId,
          quantity: qtyStr,
          expiryDate: lockedProduct.expiryDate || futureDateIso(14),
          costPrice: Math.max(0, Math.round(item.unitPrice * 0.7)),
        });

        await tx.insert(stockMovements).values({
          productId: item.productId,
          orderId: order.id,
          type: "order_restore",
          quantityChange: qtyStr,
          stockBefore: prevActual.toFixed(3),
          stockAfter: updatedProd.stockActual,
          reason: `إلغاء الطلب ${order.code || order.id}`,
          actor: String(actorId || "admin"),
        });
      }
      stockDeducted = false;
    }

    const [updatedOrder] = await tx
      .update(orders)
      .set({
        status: nextStatus,
        stockDeducted,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, order.id))
      .returning();

    await tx.insert(orderStatusHistory).values({
      orderId: order.id,
      status: nextStatus,
      changedBy: toUuidOrNull(actorId),
    });

    await recordAuditLog(tx, {
      userId: actorId,
      action: "ORDER_STATUS_UPDATED",
      entity: "orders",
      entityId: order.id,
      oldValues: { status: order.status, stockDeducted: order.stockDeducted },
      newValues: { status: nextStatus, stockDeducted },
    });

    const hist = await tx
      .select()
      .from(orderStatusHistory)
      .where(eq(orderStatusHistory.orderId, order.id))
      .orderBy(asc(orderStatusHistory.changedAt));

    return mapOrderRow(updatedOrder, items, hist);
  });
}

export async function pgAdminListStockMovements() {
  const db = getDb();
  const rows = await db
    .select()
    .from(stockMovements)
    .orderBy(desc(stockMovements.createdAt))
    .limit(100);

  return rows.map((m) => ({
    id: m.id,
    productId: m.productId,
    orderId: m.orderId,
    type: m.type,
    quantityChange: Number(m.quantityChange),
    stockBefore: m.stockBefore !== null ? Number(m.stockBefore) : null,
    stockAfter: m.stockAfter !== null ? Number(m.stockAfter) : null,
    reason: m.reason || "",
    actor: m.actor || "system",
    idempotencyKey: m.idempotencyKey || null,
    created_date: m.createdAt ? new Date(m.createdAt).toISOString() : new Date().toISOString(),
  }));
}

export async function pgAdminDashboardStats() {
  const db = getDb();
  const [allProducts, orderSummaryRows] = await Promise.all([
    pgListProducts(false),
    db
      .select({
        status: orders.status,
        count: sql<number>`count(*)::int`,
        total: sql<string>`coalesce(sum(${orders.totalAmount}), 0)`,
      })
      .from(orders)
      .groupBy(orders.status),
  ]);

  const outOfStockItems = allProducts.filter((p) => p.stock <= 0);
  const lowStockItems = allProducts.filter((p) => p.stock > 0 && p.stock <= 10);

  const today = new Date().toISOString().slice(0, 10);
  const soon = futureDateIso(3);
  const expiringSoon = allProducts.filter(
    (p) => p.expiryDate && p.expiryDate >= today && p.expiryDate <= soon,
  );

  const byStatus: Record<string, { count: number; total: number }> = {};
  let totalOrders = 0;
  let totalSales = 0;
  for (const row of orderSummaryRows) {
    const count = Number(row.count || 0);
    const total = Number(row.total || 0);
    byStatus[row.status] = { count, total };
    totalOrders += count;
    if (row.status !== "cancelled") totalSales += total;
  }

  return {
    products: {
      total: allProducts.length,
      active: allProducts.filter((p) => p.active).length,
      outOfStock: outOfStockItems.length,
      lowStock: lowStockItems.length,
      outOfStockItems: outOfStockItems.slice(0, 50),
      lowStockItems: lowStockItems.slice(0, 50),
      expiringSoon: expiringSoon.slice(0, 50),
    },
    orders: {
      total: totalOrders,
      totalSales,
      newOrders: (byStatus.placed?.count || 0) + (byStatus.confirmed?.count || 0),
      awaitingPrep: (byStatus.confirmed?.count || 0) + (byStatus.preparing?.count || 0),
      byStatus,
    },
  };
}

export async function pgAdminCreatePromotion(
  data: {
    title: string;
    subtitle?: string;
    badge?: string;
    image?: string;
    discountPercent?: number;
    startDate?: string;
    endDate?: string;
    active?: boolean;
  },
  actorId?: unknown,
) {
  const db = getDb();
  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(promotions)
      .values({
        title: data.title.trim(),
        subtitle: data.subtitle?.trim() || "",
        badge: data.badge?.trim() || "عرض",
        image: data.image?.trim() || "",
        discountPercent: Math.round(Number(data.discountPercent || 0)),
        startDate: data.startDate?.trim() || null,
        endDate: data.endDate?.trim() || null,
        isActive: data.active ?? true,
      })
      .returning();

    await recordAuditLog(tx, {
      userId: actorId,
      action: "PROMOTION_CREATED",
      entity: "promotions",
      entityId: created.id,
      newValues: { title: created.title, discountPercent: created.discountPercent },
    });

    return mapPromotionRow(created);
  });
}

export async function pgAdminUpdatePromotion(
  id: string,
  patch: Partial<{
    title: string;
    subtitle: string;
    badge: string;
    image: string;
    discountPercent: number;
    startDate: string;
    endDate: string;
    active: boolean;
  }>,
  actorId?: unknown,
) {
  if (!UUID_RE.test(id)) throw Object.assign(new Error("معرّف العرض غير صالح"), { status: 400 });
  const db = getDb();

  const { mapped, removedImage } = await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(promotions).where(eq(promotions.id, id)).limit(1);
    if (!existing) throw Object.assign(new Error("العرض غير موجود"), { status: 404 });

    const updates: Partial<typeof promotions.$inferInsert> = { updatedAt: new Date() };
    if (patch.title !== undefined) updates.title = patch.title.trim();
    if (patch.subtitle !== undefined) updates.subtitle = patch.subtitle.trim();
    if (patch.badge !== undefined) updates.badge = patch.badge.trim();
    if (patch.image !== undefined) updates.image = patch.image.trim();
    if (patch.discountPercent !== undefined) {
      updates.discountPercent = Math.round(Number(patch.discountPercent || 0));
    }
    if (patch.startDate !== undefined) updates.startDate = patch.startDate?.trim() || null;
    if (patch.endDate !== undefined) updates.endDate = patch.endDate?.trim() || null;
    if (patch.active !== undefined) updates.isActive = patch.active;

    const [updated] = await tx
      .update(promotions)
      .set(updates)
      .where(eq(promotions.id, id))
      .returning();

    await recordAuditLog(tx, {
      userId: actorId,
      action: "PROMOTION_UPDATED",
      entity: "promotions",
      entityId: id,
      oldValues: { title: existing.title, isActive: existing.isActive },
      newValues: { title: updated.title, isActive: updated.isActive },
    });

    const removed =
      existing.image && updated.image !== existing.image ? existing.image : null;

    return { mapped: mapPromotionRow(updated), removedImage: removed };
  });

  if (removedImage) await deleteMediaByUrls([removedImage]);
  return mapped;
}

export async function pgAdminDeletePromotion(id: string, actorId?: unknown) {
  if (!UUID_RE.test(id)) throw Object.assign(new Error("معرّف العرض غير صالح"), { status: 400 });
  const db = getDb();

  const oldImage = await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(promotions).where(eq(promotions.id, id)).limit(1);
    if (!existing) throw Object.assign(new Error("العرض غير موجود"), { status: 404 });

    await tx.delete(promotions).where(eq(promotions.id, id));
    await recordAuditLog(tx, {
      userId: actorId,
      action: "PROMOTION_DELETED",
      entity: "promotions",
      entityId: id,
      oldValues: { title: existing.title },
    });
    return existing.image;
  });

  if (oldImage) await deleteMediaByUrls([oldImage]);
  return { ok: true };
}

export async function pgAdminUpdateStoreSettings(
  data: {
    storeName: string;
    logo?: string;
    phone?: string;
    email?: string;
    addressLine?: string;
    openingHours?: string;
    isOpen?: boolean;
    minOrderHalalas?: number;
    deliveryFeeHalalas?: number;
    freeDeliveryOverHalalas?: number;
  },
  actorId?: unknown,
) {
  const db = getDb();

  const { saved, removedLogo } = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.id, 1))
      .limit(1);

    const values = {
      id: 1,
      storeName: data.storeName.trim(),
      logo: data.logo?.trim() ?? existing?.logo ?? "",
      phone: data.phone?.trim() ?? existing?.phone ?? DEFAULT_STORE_SETTINGS.phone,
      email: data.email?.trim() ?? existing?.email ?? DEFAULT_STORE_SETTINGS.email,
      addressLine: data.addressLine?.trim() ?? existing?.addressLine ?? DEFAULT_STORE_SETTINGS.addressLine,
      openingHours: data.openingHours?.trim() ?? existing?.openingHours ?? DEFAULT_STORE_SETTINGS.openingHours,
      isOpen: data.isOpen ?? existing?.isOpen ?? true,
      minOrderHalalas: data.minOrderHalalas ?? existing?.minOrderHalalas ?? DEFAULT_STORE_SETTINGS.minOrderHalalas,
      deliveryFee: data.deliveryFeeHalalas ?? existing?.deliveryFee ?? DEFAULT_STORE_SETTINGS.deliveryFeeHalalas,
      freeDeliveryOverHalalas:
        data.freeDeliveryOverHalalas ??
        existing?.freeDeliveryOverHalalas ??
        DEFAULT_STORE_SETTINGS.freeDeliveryOverHalalas,
      updatedBy: toUuidOrNull(actorId),
      updatedAt: new Date(),
    };

    const [row] = await tx
      .insert(storeSettings)
      .values(values)
      .onConflictDoUpdate({
        target: storeSettings.id,
        set: values,
      })
      .returning();

    await recordAuditLog(tx, {
      userId: actorId,
      action: "STORE_SETTINGS_UPDATED",
      entity: "store_settings",
      entityId: "1",
      oldValues: existing
        ? {
            storeName: existing.storeName,
            isOpen: existing.isOpen,
            deliveryFee: existing.deliveryFee,
            minOrderHalalas: existing.minOrderHalalas,
          }
        : null,
      newValues: {
        storeName: row.storeName,
        isOpen: row.isOpen,
        deliveryFee: row.deliveryFee,
        minOrderHalalas: row.minOrderHalalas,
      },
    });

    const oldLogo = existing?.logo && row.logo !== existing.logo ? existing.logo : null;
    return {
      saved: {
        ...DEFAULT_STORE_SETTINGS,
        storeName: row.storeName,
        logo: row.logo,
        phone: row.phone,
        email: row.email,
        addressLine: row.addressLine,
        openingHours: row.openingHours,
        isOpen: row.isOpen,
        minOrderHalalas: row.minOrderHalalas,
        deliveryFeeHalalas: row.deliveryFee,
        freeDeliveryOverHalalas: row.freeDeliveryOverHalalas,
        vatRate: Number(row.vatRate || 0.15),
        currency: row.currency || "SAR",
      },
      removedLogo: oldLogo,
    };
  });

  if (removedLogo) await deleteMediaByUrls([removedLogo]);
  return saved;
}

export async function pgApplyPaymentWebhook({
  provider,
  eventId,
  orderId,
  paymentStatus,
  paymentRef,
  sanitizedPayload,
}: {
  provider: "moyasar" | "tap";
  eventId: string;
  orderId?: string | null;
  paymentStatus: string;
  paymentRef: string;
  sanitizedPayload: Record<string, unknown>;
}): Promise<{ duplicate: boolean; orderUpdated: boolean }> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const cleanOrderRef = String(orderId || "").trim();
    let targetOrderUuid: string | null = null;

    if (cleanOrderRef) {
      const [foundOrder] = await tx
        .select({ id: orders.id })
        .from(orders)
        .where(
          UUID_RE.test(cleanOrderRef) ? eq(orders.id, cleanOrderRef) : eq(orders.code, cleanOrderRef),
        )
        .limit(1);
      targetOrderUuid = foundOrder?.id || null;
    }

    const insertedEvent = await tx
      .insert(paymentWebhookEvents)
      .values({
        provider,
        eventId: String(eventId).slice(0, 160),
        orderId: targetOrderUuid,
        status: String(paymentStatus).slice(0, 64),
        payload: sanitizedPayload,
      })
      .onConflictDoNothing({
        target: [paymentWebhookEvents.provider, paymentWebhookEvents.eventId],
      })
      .returning({ id: paymentWebhookEvents.id });

    if (insertedEvent.length === 0) {
      return { duplicate: true, orderUpdated: false };
    }

    let orderUpdated = false;
    if (targetOrderUuid) {
      const [prevOrder] = await tx
        .select({ paymentStatus: orders.paymentStatus, paymentRef: orders.paymentRef })
        .from(orders)
        .where(eq(orders.id, targetOrderUuid))
        .limit(1);

      await tx
        .update(orders)
        .set({
          paymentStatus: String(paymentStatus).slice(0, 32),
          paymentProvider: provider,
          paymentRef: String(paymentRef).slice(0, 160),
          updatedAt: new Date(),
        })
        .where(eq(orders.id, targetOrderUuid));

      await recordAuditLog(tx, {
        userId: null,
        action: "PAYMENT_WEBHOOK_PROCESSED",
        entity: "orders",
        entityId: targetOrderUuid,
        oldValues: prevOrder || null,
        newValues: { provider, paymentStatus, paymentRef, eventId },
      });
      orderUpdated = true;
    } else {
      await recordAuditLog(tx, {
        userId: null,
        action: "PAYMENT_WEBHOOK_UNMATCHED",
        entity: "payment_webhook_events",
        entityId: insertedEvent[0].id,
        newValues: { provider, paymentStatus, paymentRef, eventId, rawOrderId: cleanOrderRef || null },
      });
    }

    return { duplicate: false, orderUpdated };
  });
}
