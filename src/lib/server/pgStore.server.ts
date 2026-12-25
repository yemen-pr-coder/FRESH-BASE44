import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql } from "drizzle-orm";
import {
  getDb,
  getPgErrorCode,
  isStatementTimeoutError,
  isTransientDbError,
  sanitizeDbErrorMessage,
  schedulePoolResetOnTimeout,
  withDbRetry,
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
  roles,
  stockMovements,
  storeSettings,
  users,
} from "../db/schema.ts";
import { DEFAULT_STORE_SETTINGS, isTerminalStatus, isValidStatusTransition, ORDER_STATUSES } from "../adminValidation.js";
import { deleteMediaByUrls } from "../mediaStore.server.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const STATUS_LABELS: Record<string, string> = {
  placed: "تم الطلب",
  needs_review: "يحتاج مراجعة",
  confirmed: "تأكيد الطلب",
  preparing: "قيد التجهيز",
  ready_for_delivery: "جاهز للتوصيل",
  out_for_delivery: "خرج للتوصيل",
  delivered: "تم التوصيل",
  failed_delivery: "تعذر التوصيل",
  returned: "مرتجع",
  cancelled: "ملغي",
};

const CORE_TIMELINE_STATUSES = [
  "placed",
  "confirmed",
  "preparing",
  "ready_for_delivery",
  "out_for_delivery",
  "delivered",
];

const EXCEPTION_ORDER_STATUSES = new Set([
  "needs_review",
  "failed_delivery",
  "returned",
  "cancelled",
]);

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

function mapPromotionRow(row: typeof promotions.$inferSelect, productIds: string[] = []) {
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
    productIds,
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

  if (EXCEPTION_ORDER_STATUSES.has(currentStatus)) {
    const seen = new Set<string>();
    const entries: Array<{ status: string; label: string; done: boolean; at: string | null }> =
      historyRows.map((h) => {
        seen.add(h.status);
        return {
          status: h.status,
          label: STATUS_LABELS[h.status] || h.status,
          done: true,
          at: new Date(h.changedAt).toISOString(),
        };
      });
    if (!seen.has("placed")) {
      entries.unshift({
        status: "placed",
        label: STATUS_LABELS.placed,
        done: true,
        at: historyAt.get("placed") || null,
      });
    }
    if (!seen.has(currentStatus)) {
      entries.push({
        status: currentStatus,
        label: STATUS_LABELS[currentStatus] || currentStatus,
        done: true,
        at: historyAt.get(currentStatus) || null,
      });
    }
    return entries;
  }

  const currentIdx = CORE_TIMELINE_STATUSES.indexOf(currentStatus);
  return CORE_TIMELINE_STATUSES.map((status: string, idx: number) => ({
    status,
    label: STATUS_LABELS[status] || status,
    done: historyAt.has(status) || currentIdx >= idx,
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
    codCollectedBy: order.codCollectedBy || null,
    codCollectedAt: order.codCollectedAt ? new Date(order.codCollectedAt).toISOString() : null,
    codCollectedAmountHalalas: order.codCollectedAmount ?? null,
    returnInspectionStatus: order.returnInspectionStatus || null,
    returnInspectedBy: order.returnInspectedBy || null,
    returnInspectedAt: order.returnInspectedAt ? new Date(order.returnInspectedAt).toISOString() : null,
    returnInspectionNotes: order.returnInspectionNotes || "",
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

const SCHEMA_READY_CACHE_TTL_MS = 5 * 60_000;
const SCHEMA_UNREADY_CACHE_TTL_MS = 10_000;
let cachedSchemaState: {
  checkedAt: number;
  coreReady: boolean;
  promotionsReady: boolean;
  rateLimitsReady: boolean;
  orderLifecycleMigrationReady: boolean;
  unreachable: boolean;
} | null = null;
let inFlightSchemaCheck: Promise<{
  coreReady: boolean;
  promotionsReady: boolean;
  rateLimitsReady: boolean;
  orderLifecycleMigrationReady: boolean;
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

/**
 * Executes a read-only PostgreSQL query with automatic recovery from transient
 * pool/socket errors and PostgreSQL SQLSTATE 57014 (`statement_timeout`).
 * When 57014 triggers (common on cold pooler wake-up or strict role defaults),
 * it retries inside an explicit transaction using `SET LOCAL statement_timeout`,
 * which stays strictly scoped to the transaction and is Supavisor-pooler safe.
 */
export async function executeReadWithTimeoutRecovery<T>(
  db: Database,
  runQuery: (executor: Database) => Promise<T>,
  extendedTimeoutMs = 15_000,
): Promise<T> {
  const startedAt = Date.now();
  const runWithExtendedStatementTimeout = async () => {
    const safeMs = Math.max(5_000, Math.min(30_000, Math.trunc(extendedTimeoutMs)));
    return db.transaction(async (tx) => {
      await tx.execute(sql.raw(`SET LOCAL statement_timeout = '${safeMs}'`));
      return runQuery(tx as unknown as Database);
    });
  };

  try {
    return await runQuery(db);
  } catch (err) {
    const elapsedMs = Date.now() - startedAt;
    const code = getPgErrorCode(err);
    if (code === "ETIMEDOUT" || code === "QUERY_TIMEOUT" || code === "QUEUE_TIMEOUT") {
      schedulePoolResetOnTimeout();
      throw err;
    }
    if (isStatementTimeoutError(err)) {
      if (elapsedMs > 4_500) {
        schedulePoolResetOnTimeout();
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 60));
      return runWithExtendedStatementTimeout();
    }
    if (!isTransientDbError(err)) {
      throw err;
    }
    if (elapsedMs > 4_500) {
      schedulePoolResetOnTimeout();
      throw err;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
    try {
      return await runQuery(db);
    } catch (retryErr) {
      if (isStatementTimeoutError(retryErr) && Date.now() - startedAt <= 5_000) {
        return runWithExtendedStatementTimeout();
      }
      throw retryErr;
    }
  }
}

export async function getPostgresSchemaReadiness(): Promise<{
  coreReady: boolean;
  promotionsReady: boolean;
  rateLimitsReady: boolean;
  orderLifecycleMigrationReady: boolean;
  unreachable: boolean;
}> {
  const now = Date.now();
  const activeTtlMs = cachedSchemaState?.coreReady
    ? SCHEMA_READY_CACHE_TTL_MS
    : SCHEMA_UNREADY_CACHE_TTL_MS;
  if (cachedSchemaState && now - cachedSchemaState.checkedAt < activeTtlMs) {
    return cachedSchemaState;
  }
  if (inFlightSchemaCheck) {
    return inFlightSchemaCheck;
  }

  inFlightSchemaCheck = (async () => {
    try {
      const db = getDb();
      const res = await withTimeout(
        withDbRetry(
          () =>
            db.execute(sql`
              SELECT
                to_regclass('public.categories') IS NOT NULL AS has_categories,
                to_regclass('public.products') IS NOT NULL AS has_products,
                to_regclass('public.store_settings') IS NOT NULL AS has_store_settings,
                to_regclass('public.promotions') IS NOT NULL AS has_promotions,
                to_regclass('public.rate_limits') IS NOT NULL AS has_rate_limits,
                EXISTS (
                  SELECT 1
                  FROM information_schema.columns
                  WHERE table_schema = 'public'
                    AND table_name = 'orders'
                    AND column_name = 'return_inspection_status'
                ) AS has_return_inspection
            `),
          { maxAttempts: 2, baseDelayMs: 120 },
        ),
        6000,
        "PostgreSQL schema readiness probe timed out after 6000ms",
      );
      const row = (Array.isArray(res) ? res[0] : (res as { rows?: unknown[] })?.rows?.[0]) as
        | Record<string, unknown>
        | undefined;

      const coreReady = Boolean(
        row?.has_categories && row?.has_products && row?.has_store_settings,
      );
      const promotionsReady = Boolean(row?.has_promotions);
      const rateLimitsReady = Boolean(row?.has_rate_limits);
      const orderLifecycleMigrationReady = Boolean(row?.has_return_inspection);

      cachedSchemaState = {
        checkedAt: Date.now(),
        coreReady,
        promotionsReady,
        rateLimitsReady,
        orderLifecycleMigrationReady,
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
        rateLimitsReady: false,
        orderLifecycleMigrationReady: false,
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

export async function pgListCategories(activeOnly = true, db: Database = getDb()) {
  try {
    const rows = await executeReadWithTimeoutRecovery(db, (executor) =>
      activeOnly
        ? executor
            .select()
            .from(categories)
            .where(eq(categories.isActive, true))
            .orderBy(asc(categories.sortOrder), asc(categories.name))
        : executor
            .select()
            .from(categories)
            .orderBy(asc(categories.sortOrder), asc(categories.name)),
    );
    return rows.map(mapCategoryRow);
  } catch (err) {
    if (getPgErrorCode(err) !== "42703") throw err;
    warnPendingMigrationOnce("categories", err);
    const legacyRows = await executeReadWithTimeoutRecovery(db, (executor) =>
      activeOnly
        ? executor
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
        : executor
            .select({
              id: categories.id,
              name: categories.name,
              slug: categories.slug,
              isActive: categories.isActive,
              createdAt: categories.createdAt,
            })
            .from(categories)
            .orderBy(asc(categories.name)),
    );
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

export async function pgListProducts(activeOnly = true, db: Database = getDb()) {
  try {
    const rows = await executeReadWithTimeoutRecovery(db, (executor) =>
      activeOnly
        ? executor
            .select({ product: products, categorySlug: categories.slug })
            .from(products)
            .leftJoin(categories, eq(products.categoryId, categories.id))
            .where(eq(products.isActive, true))
            .orderBy(asc(products.sortOrder), asc(products.name))
        : executor
            .select({ product: products, categorySlug: categories.slug })
            .from(products)
            .leftJoin(categories, eq(products.categoryId, categories.id))
            .orderBy(asc(products.sortOrder), asc(products.name)),
    );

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
    const rows = await executeReadWithTimeoutRecovery(db, (executor) =>
      activeOnly
        ? executor
            .select(legacySelect)
            .from(products)
            .leftJoin(categories, eq(products.categoryId, categories.id))
            .where(eq(products.isActive, true))
            .orderBy(asc(products.name))
        : executor
            .select(legacySelect)
            .from(products)
            .leftJoin(categories, eq(products.categoryId, categories.id))
            .orderBy(asc(products.name)),
    );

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

export async function pgGetActiveProductById(id: string, db: Database = getDb()) {
  if (!UUID_RE.test(id)) return null;
  try {
    const [row] = await executeReadWithTimeoutRecovery(db, (executor) =>
      executor
        .select({ product: products, categorySlug: categories.slug })
        .from(products)
        .leftJoin(categories, eq(products.categoryId, categories.id))
        .where(eq(products.id, id))
        .limit(1),
    );

    if (!row || !row.product.isActive) return null;
    return mapProductRow(row.product, row.categorySlug);
  } catch (err) {
    if (getPgErrorCode(err) !== "42703") throw err;
    warnPendingMigrationOnce("product", err);
    const list = await pgListProducts(true, db);
    return list.find((p) => p.id === id) || null;
  }
}

export async function pgGetStoreSettings(db: Database = getDb()) {
  try {
    const [row] = await executeReadWithTimeoutRecovery(db, (executor) =>
      executor
        .select()
        .from(storeSettings)
        .where(eq(storeSettings.id, 1))
        .limit(1),
    );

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
    const [legacyRow] = await executeReadWithTimeoutRecovery(db, (executor) =>
      executor
        .select({
          id: storeSettings.id,
          isOpen: storeSettings.isOpen,
          vatRate: storeSettings.vatRate,
          deliveryFee: storeSettings.deliveryFee,
          currency: storeSettings.currency,
        })
        .from(storeSettings)
        .where(eq(storeSettings.id, 1))
        .limit(1),
    );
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

export async function pgListPromotions(activeOnly = false, db: Database = getDb()) {
  try {
    const rows = await executeReadWithTimeoutRecovery(db, (executor) =>
      activeOnly
        ? executor
            .select()
            .from(promotions)
            .where(eq(promotions.isActive, true))
            .orderBy(desc(promotions.createdAt))
            .limit(20)
        : executor.select().from(promotions).orderBy(desc(promotions.createdAt)).limit(100),
    );

    if (rows.length === 0) {
      return [];
    }

    const productTagRows = await executeReadWithTimeoutRecovery(db, (executor) =>
      executor
        .select({ id: products.id, tags: products.tags })
        .from(products)
        .where(sql`jsonb_array_length(${products.tags}) > 0`),
    ).catch(() => []);

    const productsByPromo = new Map<string, string[]>();
    for (const p of productTagRows) {
      const tags = Array.isArray(p.tags) ? p.tags : [];
      for (const t of tags) {
        if (typeof t === "string" && t.startsWith("promo:")) {
          const promoId = t.slice(6);
          const list = productsByPromo.get(promoId) || [];
          list.push(p.id);
          productsByPromo.set(promoId, list);
        }
      }
    }

    return rows.map((row) => mapPromotionRow(row, productsByPromo.get(row.id) || []));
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
  customerId?: string;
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
  const cleanCustomerId = typeof options.customerId === "string" ? options.customerId.trim() : "";
  if (cleanCustomerId && UUID_RE.test(cleanCustomerId)) {
    conditions.push(eq(orders.customerId, cleanCustomerId));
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

    // Perishable fresh produce MUST NOT auto-restock on return; require warehouse inspection first.
    const nextReturnInspectionStatus =
      nextStatus === "returned" ? "inspection_pending" : order.returnInspectionStatus ?? null;

    const [updatedOrder] = await tx
      .update(orders)
      .set({
        status: nextStatus,
        stockDeducted,
        returnInspectionStatus: nextReturnInspectionStatus,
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
      oldValues: {
        status: order.status,
        stockDeducted: order.stockDeducted,
        returnInspectionStatus: order.returnInspectionStatus ?? null,
      },
      newValues: {
        status: nextStatus,
        stockDeducted,
        returnInspectionStatus: nextReturnInspectionStatus,
      },
    });

    const hist = await tx
      .select()
      .from(orderStatusHistory)
      .where(eq(orderStatusHistory.orderId, order.id))
      .orderBy(asc(orderStatusHistory.changedAt));

    return mapOrderRow(updatedOrder, items, hist);
  });
}

export async function pgAdminInspectReturnedOrder(
  id: string,
  options: { decision: "restock_approved" | "damaged"; note?: string },
  actorId?: unknown,
) {
  if (!UUID_RE.test(id)) throw Object.assign(new Error("معرّف الطلب غير صالح"), { status: 400 });
  const decision = options.decision;
  if (decision !== "restock_approved" && decision !== "damaged") {
    throw Object.assign(new Error("قرار فحص المرتجع غير صالح"), { status: 400 });
  }
  const cleanNote = options.note ? String(options.note).trim().slice(0, 400) : "";
  const db = getDb();

  return db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(orders)
      .where(eq(orders.id, id))
      .for("update")
      .limit(1);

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

    const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    let stockDeducted = order.stockDeducted;
    const inspectedAt = new Date();

    if (decision === "restock_approved") {
      if (!order.stockDeducted) {
        throw Object.assign(
          new Error("تمت استعادة مخزون هذا الطلب مسبقاً"),
          { status: 400, code: "STOCK_ALREADY_RESTORED" },
        );
      }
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
            updatedAt: inspectedAt,
          })
          .where(eq(products.id, item.productId))
          .returning({ stockActual: products.stockActual });

        await tx.insert(inventoryBatches).values({
          productId: item.productId,
          quantity: qtyStr,
          expiryDate: lockedProduct.expiryDate || futureDateIso(7),
          costPrice: Math.max(0, Math.round(item.unitPrice * 0.7)),
        });

        await tx.insert(stockMovements).values({
          productId: item.productId,
          orderId: order.id,
          type: "order_restore",
          quantityChange: qtyStr,
          stockBefore: prevActual.toFixed(3),
          stockAfter: updatedProd.stockActual,
          reason: `اعتماد فحص المرتجع وإعادته للمخزون القابل للبيع (${order.code || order.id})`,
          actor: String(actorId || "warehouse"),
        });
      }
      stockDeducted = false;
    } else {
      for (const item of items) {
        const qtyNum = Number(item.quantity);
        if (!Number.isFinite(qtyNum) || qtyNum <= 0) continue;
        const [lockedProduct] = await tx
          .select({ stockActual: products.stockActual })
          .from(products)
          .where(eq(products.id, item.productId))
          .limit(1);
        const currentStock = Number(lockedProduct?.stockActual ?? 0).toFixed(3);

        await tx.insert(stockMovements).values({
          productId: item.productId,
          orderId: order.id,
          type: "return_damaged",
          quantityChange: "0.000",
          stockBefore: currentStock,
          stockAfter: currentStock,
          reason: `مرتجع تالف / مستبعد من المخزون القابل للبيع (${order.code || order.id})`,
          actor: String(actorId || "warehouse"),
        });
      }
    }

    const [updatedOrder] = await tx
      .update(orders)
      .set({
        stockDeducted,
        returnInspectionStatus: decision,
        returnInspectedBy: toUuidOrNull(actorId),
        returnInspectedAt: inspectedAt,
        returnInspectionNotes: cleanNote,
        updatedAt: inspectedAt,
      })
      .where(eq(orders.id, order.id))
      .returning();

    await recordAuditLog(tx, {
      userId: actorId,
      action:
        decision === "restock_approved"
          ? "RETURN_RESTOCK_APPROVED"
          : "RETURN_DAMAGED_DISCARDED",
      entity: "orders",
      entityId: order.id,
      oldValues: {
        returnInspectionStatus: order.returnInspectionStatus ?? "inspection_pending",
        stockDeducted: order.stockDeducted,
      },
      newValues: {
        returnInspectionStatus: decision,
        stockDeducted,
        inspectedBy: toUuidOrNull(actorId),
        inspectedAt: inspectedAt.toISOString(),
        note: cleanNote || null,
      },
    });

    const hist = await tx
      .select()
      .from(orderStatusHistory)
      .where(eq(orderStatusHistory.orderId, order.id))
      .orderBy(asc(orderStatusHistory.changedAt));

    return mapOrderRow(updatedOrder, items, hist);
  });
}

export async function pgAdminRecordCodCollection(
  id: string,
  options: { collectedAmountHalalas?: number; note?: string } = {},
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

    if (order.paymentMethodId !== "cash") {
      throw Object.assign(new Error("هذا الطلب لا يستخدم الدفع عند الاستلام"), { status: 400 });
    }
    if (order.status === "cancelled" || order.status === "returned") {
      throw Object.assign(new Error("لا يمكن توثيق تحصيل طلب ملغي أو مرتجع"), { status: 400 });
    }

    if (
      options.collectedAmountHalalas !== undefined &&
      Number(options.collectedAmountHalalas) !== Number(order.totalAmount)
    ) {
      throw Object.assign(new Error("المبلغ المحصّل لا يطابق إجمالي الطلب"), { status: 400 });
    }

    const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    const hist = await tx
      .select()
      .from(orderStatusHistory)
      .where(eq(orderStatusHistory.orderId, order.id))
      .orderBy(asc(orderStatusHistory.changedAt));

    if (order.paymentStatus === "paid") {
      return mapOrderRow(order, items, hist);
    }

    const collectedAt = new Date();
    const collectedByUuid = toUuidOrNull(actorId);
    const paymentRef = `COD-${order.code || order.id.slice(0, 8)}`;
    const [updatedOrder] = await tx
      .update(orders)
      .set({
        paymentStatus: "paid",
        paymentProvider: "cod",
        paymentRef,
        codCollectedBy: collectedByUuid,
        codCollectedAt: collectedAt,
        codCollectedAmount: Number(order.totalAmount),
        updatedAt: collectedAt,
      })
      .where(eq(orders.id, order.id))
      .returning();

    await recordAuditLog(tx, {
      userId: actorId,
      action: "COD_PAYMENT_COLLECTED",
      entity: "orders",
      entityId: order.id,
      oldValues: { paymentStatus: order.paymentStatus, paymentRef: order.paymentRef },
      newValues: {
        paymentStatus: "paid",
        paymentProvider: "cod",
        paymentRef,
        collectedAmountHalalas: order.totalAmount,
        collectedBy: collectedByUuid,
        collectedAt: collectedAt.toISOString(),
        note: options.note ? String(options.note).slice(0, 200) : null,
      },
    });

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

async function syncPromotionProductTags(
  tx: Database,
  promoId: string,
  productIds: string[],
) {
  const tag = `promo:${promoId}`;
  const targetIds = new Set(productIds.filter((id) => UUID_RE.test(String(id))));
  const allProdRows = await tx.select({ id: products.id, tags: products.tags }).from(products);

  for (const prod of allProdRows) {
    const currentTags = Array.isArray(prod.tags) ? prod.tags : [];
    const hasTag = currentTags.includes(tag);
    const shouldHave = targetIds.has(prod.id);
    if (shouldHave && !hasTag) {
      await tx
        .update(products)
        .set({ tags: [...currentTags, tag], updatedAt: new Date() })
        .where(eq(products.id, prod.id));
    } else if (!shouldHave && hasTag) {
      await tx
        .update(products)
        .set({ tags: currentTags.filter((t) => t !== tag), updatedAt: new Date() })
        .where(eq(products.id, prod.id));
    }
  }
  return Array.from(targetIds);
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
    productIds?: string[];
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

    const linkedIds = Array.isArray(data.productIds)
      ? await syncPromotionProductTags(tx as unknown as Database, created.id, data.productIds)
      : [];

    await recordAuditLog(tx, {
      userId: actorId,
      action: "PROMOTION_CREATED",
      entity: "promotions",
      entityId: created.id,
      newValues: { title: created.title, discountPercent: created.discountPercent, productIds: linkedIds },
    });

    return mapPromotionRow(created, linkedIds);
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
    productIds: string[];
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

    let linkedIds: string[] = [];
    if (Array.isArray(patch.productIds)) {
      linkedIds = await syncPromotionProductTags(tx as unknown as Database, id, patch.productIds);
    } else {
      const prodRows = await tx.select({ id: products.id, tags: products.tags }).from(products);
      const tag = `promo:${id}`;
      linkedIds = prodRows.filter((p) => Array.isArray(p.tags) && p.tags.includes(tag)).map((p) => p.id);
    }

    await recordAuditLog(tx, {
      userId: actorId,
      action: "PROMOTION_UPDATED",
      entity: "promotions",
      entityId: id,
      oldValues: { title: existing.title, isActive: existing.isActive },
      newValues: { title: updated.title, isActive: updated.isActive, productIds: linkedIds },
    });

    const removed =
      existing.image && updated.image !== existing.image ? existing.image : null;

    return { mapped: mapPromotionRow(updated, linkedIds), removedImage: removed };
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

    await syncPromotionProductTags(tx as unknown as Database, id, []);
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
    vatRate?: number;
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

    const vatStr =
      data.vatRate !== undefined && Number.isFinite(Number(data.vatRate))
        ? Math.max(0, Math.min(1, Number(data.vatRate))).toFixed(4)
        : existing?.vatRate ?? "0.1500";

    const values = {
      id: 1,
      storeName: data.storeName.trim(),
      logo: data.logo?.trim() ?? existing?.logo ?? "",
      phone: data.phone?.trim() ?? existing?.phone ?? DEFAULT_STORE_SETTINGS.phone,
      email: data.email?.trim() ?? existing?.email ?? DEFAULT_STORE_SETTINGS.email,
      addressLine: data.addressLine?.trim() ?? existing?.addressLine ?? DEFAULT_STORE_SETTINGS.addressLine,
      openingHours: data.openingHours?.trim() ?? existing?.openingHours ?? DEFAULT_STORE_SETTINGS.openingHours,
      isOpen: data.isOpen ?? existing?.isOpen ?? true,
      vatRate: vatStr,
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
            vatRate: existing.vatRate,
            deliveryFee: existing.deliveryFee,
            minOrderHalalas: existing.minOrderHalalas,
            freeDeliveryOverHalalas: existing.freeDeliveryOverHalalas,
          }
        : null,
      newValues: {
        storeName: row.storeName,
        isOpen: row.isOpen,
        vatRate: row.vatRate,
        deliveryFee: row.deliveryFee,
        minOrderHalalas: row.minOrderHalalas,
        freeDeliveryOverHalalas: row.freeDeliveryOverHalalas,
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
  expectedAmountHalalas = null,
  currency = null,
  sanitizedPayload,
}: {
  provider: "moyasar" | "tap";
  eventId: string;
  orderId?: string | null;
  paymentStatus: string;
  paymentRef: string;
  expectedAmountHalalas?: number | null;
  currency?: string | null;
  sanitizedPayload: Record<string, unknown>;
}): Promise<{ duplicate: boolean; orderUpdated: boolean; mismatch?: boolean }> {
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
        .select({
          paymentStatus: orders.paymentStatus,
          paymentRef: orders.paymentRef,
          totalAmount: orders.totalAmount,
          status: orders.status,
        })
        .from(orders)
        .where(eq(orders.id, targetOrderUuid))
        .for("update")
        .limit(1);

      const normalizedCurrency = currency ? String(currency).trim().toUpperCase() : "SAR";
      const currencyMismatch = normalizedCurrency !== "SAR";
      const amountMismatch =
        expectedAmountHalalas !== null &&
        expectedAmountHalalas !== undefined &&
        (!Number.isFinite(Number(expectedAmountHalalas)) ||
          Math.round(Number(expectedAmountHalalas)) !== Number(prevOrder?.totalAmount ?? -1));

      if (currencyMismatch || amountMismatch) {
        await recordAuditLog(tx, {
          userId: null,
          action: "PAYMENT_WEBHOOK_MISMATCH",
          entity: "orders",
          entityId: targetOrderUuid,
          oldValues: prevOrder || null,
          newValues: {
            provider,
            paymentStatus,
            paymentRef,
            eventId,
            expectedAmountHalalas,
            orderTotalAmount: prevOrder?.totalAmount ?? null,
            currency: normalizedCurrency,
          },
        });
        return { duplicate: false, orderUpdated: false, mismatch: true };
      }

      const prevNormalized = String(prevOrder?.paymentStatus || "").toLowerCase();
      const nextNormalized = String(paymentStatus || "").toLowerCase();
      const isAlreadySettled = prevNormalized === "paid" || prevNormalized === "captured";
      const isRefundEvent = nextNormalized === "refunded" || nextNormalized === "void";

      if (isAlreadySettled && !isRefundEvent) {
        return { duplicate: false, orderUpdated: false };
      }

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

export async function pgAdminListCustomers() {
  const db = getDb();
  const [customerRows, orderRows] = await Promise.all([
    db
      .select({
        id: users.id,
        email: users.email,
        role: users.role,
        isActive: users.isActive,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.role, "customer"))
      .orderBy(desc(users.createdAt)),
    db
      .select({
        id: orders.id,
        code: orders.code,
        customerId: orders.customerId,
        customerName: orders.customerName,
        customerPhone: orders.customerPhone,
        city: orders.city,
        status: orders.status,
        totalAmount: orders.totalAmount,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .orderBy(desc(orders.createdAt)),
  ]);

  const statsMap = new Map<
    string,
    {
      ordersCount: number;
      completedCount: number;
      totalSalesHalalas: number;
      lastOrderAt: string | null;
      lastOrderCode: string | null;
      name: string;
      phone: string;
      city: string;
    }
  >();

  for (const o of orderRows) {
    const existing = statsMap.get(o.customerId) || {
      ordersCount: 0,
      completedCount: 0,
      totalSalesHalalas: 0,
      lastOrderAt: null,
      lastOrderCode: null,
      name: "",
      phone: "",
      city: "",
    };
    existing.ordersCount += 1;
    if (o.status !== "cancelled") {
      existing.totalSalesHalalas += Number(o.totalAmount || 0);
      if (o.status === "delivered") existing.completedCount += 1;
    }
    const createdIso = o.createdAt ? new Date(o.createdAt).toISOString() : null;
    if (!existing.lastOrderAt && createdIso) {
      existing.lastOrderAt = createdIso;
      existing.lastOrderCode = o.code || null;
    }
    if (!existing.name && o.customerName) existing.name = o.customerName;
    if (!existing.phone && o.customerPhone) existing.phone = o.customerPhone;
    if (!existing.city && o.city) existing.city = o.city;
    statsMap.set(o.customerId, existing);
  }

  return customerRows.map((c) => {
    const s = statsMap.get(c.id);
    return {
      id: c.id,
      email: c.email,
      name: s?.name || c.email.split("@")[0],
      phone: s?.phone || "",
      city: s?.city || "",
      isActive: c.isActive,
      ordersCount: s?.ordersCount || 0,
      completedCount: s?.completedCount || 0,
      totalSalesHalalas: s?.totalSalesHalalas || 0,
      lastOrderAt: s?.lastOrderAt || null,
      lastOrderCode: s?.lastOrderCode || null,
      createdAt: c.createdAt ? new Date(c.createdAt).toISOString() : new Date().toISOString(),
    };
  });
}

export async function pgAdminGetReports(days = 30) {
  const safeDays = [7, 14, 30, 90].includes(Number(days)) ? Number(days) : 30;
  const db = getDb();

  const [allOrders, allItems, allCustomers] = await Promise.all([
    db
      .select({
        id: orders.id,
        customerId: orders.customerId,
        customerName: orders.customerName,
        status: orders.status,
        totalAmount: orders.totalAmount,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .orderBy(desc(orders.createdAt)),
    db
      .select({
        orderId: orderItems.orderId,
        productId: orderItems.productId,
        productName: orderItems.productName,
        quantity: orderItems.quantity,
        unitPrice: orderItems.unitPrice,
      })
      .from(orderItems),
    db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.role, "customer")),
  ]);

  const now = new Date();
  const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const startOfWeek = new Date(startOfToday.getTime() - 6 * 86_400_000);
  const startOfMonth = new Date(startOfToday.getTime() - 29 * 86_400_000);
  const seriesStart = new Date(startOfToday.getTime() - (safeDays - 1) * 86_400_000);

  let todaySalesHalalas = 0;
  let weekSalesHalalas = 0;
  let monthSalesHalalas = 0;
  let totalSalesHalalas = 0;
  let todayOrders = 0;
  let weekOrders = 0;
  let monthOrders = 0;
  let deliveredOrders = 0;
  let cancelledOrders = 0;

  const nonCancelledIds = new Set<string>();
  const orderingCustomers = new Set<string>();
  const customerAgg = new Map<
    string,
    { customerId: string; name: string; email: string; ordersCount: number; totalSalesHalalas: number; lastOrderAt: string | null }
  >();
  const emailById = new Map(allCustomers.map((c) => [c.id, c.email]));

  const dailyBuckets = new Map<string, { date: string; salesHalalas: number; ordersCount: number }>();
  for (let i = 0; i < safeDays; i += 1) {
    const d = new Date(seriesStart.getTime() + i * 86_400_000);
    const key = d.toISOString().slice(0, 10);
    dailyBuckets.set(key, { date: key, salesHalalas: 0, ordersCount: 0 });
  }

  for (const o of allOrders) {
    const created = o.createdAt ? new Date(o.createdAt) : now;
    const total = Number(o.totalAmount || 0);
    const isCancelled = o.status === "cancelled";

    if (created >= startOfToday) todayOrders += 1;
    if (created >= startOfWeek) weekOrders += 1;
    if (created >= startOfMonth) monthOrders += 1;
    if (o.status === "delivered") deliveredOrders += 1;
    if (isCancelled) cancelledOrders += 1;

    if (!isCancelled) {
      nonCancelledIds.add(o.id);
      orderingCustomers.add(o.customerId);
      totalSalesHalalas += total;
      if (created >= startOfToday) todaySalesHalalas += total;
      if (created >= startOfWeek) weekSalesHalalas += total;
      if (created >= startOfMonth) monthSalesHalalas += total;

      const dayKey = created.toISOString().slice(0, 10);
      const bucket = dailyBuckets.get(dayKey);
      if (bucket) {
        bucket.salesHalalas += total;
        bucket.ordersCount += 1;
      }

      const prevCust = customerAgg.get(o.customerId) || {
        customerId: o.customerId,
        name: o.customerName || emailById.get(o.customerId)?.split("@")[0] || "عميل",
        email: emailById.get(o.customerId) || "",
        ordersCount: 0,
        totalSalesHalalas: 0,
        lastOrderAt: created.toISOString(),
      };
      prevCust.ordersCount += 1;
      prevCust.totalSalesHalalas += total;
      customerAgg.set(o.customerId, prevCust);
    }
  }

  const productAgg = new Map<
    string,
    { productId: string; name: string; totalQty: number; totalSalesHalalas: number; orderIds: Set<string> }
  >();
  for (const it of allItems) {
    if (!nonCancelledIds.has(it.orderId)) continue;
    const qty = Number(it.quantity || 0);
    const rev = Math.round(Number(it.unitPrice || 0) * qty);
    const prev = productAgg.get(it.productId) || {
      productId: it.productId,
      name: it.productName || "منتج",
      totalQty: 0,
      totalSalesHalalas: 0,
      orderIds: new Set<string>(),
    };
    prev.totalQty += qty;
    prev.totalSalesHalalas += rev;
    prev.orderIds.add(it.orderId);
    productAgg.set(it.productId, prev);
  }

  const topProducts = Array.from(productAgg.values())
    .sort((a, b) => b.totalSalesHalalas - a.totalSalesHalalas)
    .slice(0, 8)
    .map((p) => ({
      productId: p.productId,
      name: p.name,
      totalQty: Number(p.totalQty.toFixed(2)),
      totalSalesHalalas: p.totalSalesHalalas,
      ordersCount: p.orderIds.size,
    }));

  const topCustomers = Array.from(customerAgg.values())
    .sort((a, b) => b.totalSalesHalalas - a.totalSalesHalalas)
    .slice(0, 8);

  const totalRegisteredCustomers = Math.max(allCustomers.length, orderingCustomers.size);
  const conversionRate =
    totalRegisteredCustomers > 0
      ? Number(((orderingCustomers.size / totalRegisteredCustomers) * 100).toFixed(1))
      : 0;

  return {
    days: safeDays,
    summary: {
      todaySalesHalalas,
      weekSalesHalalas,
      monthSalesHalalas,
      totalSalesHalalas,
      todayOrders,
      weekOrders,
      monthOrders,
      totalOrders: allOrders.length,
      deliveredOrders,
      cancelledOrders,
      activeCustomers: orderingCustomers.size,
      totalCustomers: allCustomers.length,
      conversionRate,
    },
    dailySeries: Array.from(dailyBuckets.values()),
    topProducts,
    topCustomers,
  };
}

export async function pgAdminListAuditLogs(options: {
  page?: number;
  limit?: number;
  entity?: string;
  action?: string;
  userId?: string;
  dateFrom?: string;
  dateTo?: string;
} = {}) {
  const db = getDb();
  const page = Math.max(1, Math.floor(Number(options.page || 1)));
  const limit = Math.min(100, Math.max(1, Math.floor(Number(options.limit || 25))));

  const conditions = [];
  if (options.entity && options.entity !== "all") {
    conditions.push(eq(auditLogs.entity, options.entity.trim()));
  }
  if (options.action && options.action !== "all") {
    conditions.push(eq(auditLogs.action, options.action.trim()));
  }
  if (options.userId && UUID_RE.test(options.userId.trim())) {
    conditions.push(eq(auditLogs.userId, options.userId.trim()));
  }
  if (options.dateFrom) {
    const start = new Date(`${options.dateFrom.trim()}T00:00:00.000Z`);
    if (!Number.isNaN(start.getTime())) conditions.push(gte(auditLogs.createdAt, start));
  }
  if (options.dateTo) {
    const end = new Date(`${options.dateTo.trim()}T23:59:59.999Z`);
    if (!Number.isNaN(end.getTime())) conditions.push(lte(auditLogs.createdAt, end));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const countQ = db.select({ total: sql<number>`count(*)::int` }).from(auditLogs);
  const [countRow] = whereClause ? await countQ.where(whereClause) : await countQ;
  const total = Number(countRow?.total || 0);
  const totalPages = total === 0 ? 1 : Math.ceil(total / limit);
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * limit;

  const baseQ = db
    .select({
      id: auditLogs.id,
      userId: auditLogs.userId,
      userEmail: users.email,
      action: auditLogs.action,
      entity: auditLogs.entity,
      entityId: auditLogs.entityId,
      oldValues: auditLogs.oldValues,
      newValues: auditLogs.newValues,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .leftJoin(users, eq(auditLogs.userId, users.id));

  const filteredQ = whereClause ? baseQ.where(whereClause) : baseQ;
  const [rows, distinctMeta] = await Promise.all([
    filteredQ.orderBy(desc(auditLogs.createdAt)).limit(limit).offset(offset),
    db
      .selectDistinct({ entity: auditLogs.entity, action: auditLogs.action })
      .from(auditLogs)
      .limit(200),
  ]);

  const entities = Array.from(new Set(distinctMeta.map((m) => m.entity).filter(Boolean))).sort();
  const actions = Array.from(new Set(distinctMeta.map((m) => m.action).filter(Boolean))).sort();

  return {
    items: rows.map((r) => ({
      ...r,
      createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
    })),
    total,
    page: safePage,
    limit,
    totalPages,
    filters: { entities, actions },
  };
}

export async function pgAdminListInventoryOverview(options: {
  page?: number;
  limit?: number;
  productId?: string;
  type?: string;
} = {}) {
  const db = getDb();
  const page = Math.max(1, Math.floor(Number(options.page || 1)));
  const limit = Math.min(100, Math.max(1, Math.floor(Number(options.limit || 20))));

  const conditions = [];
  if (options.productId && UUID_RE.test(options.productId.trim())) {
    conditions.push(eq(stockMovements.productId, options.productId.trim()));
  }
  if (options.type && options.type !== "all") {
    conditions.push(eq(stockMovements.type, options.type.trim()));
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const countQ = db.select({ total: sql<number>`count(*)::int` }).from(stockMovements);
  const [countRow] = whereClause ? await countQ.where(whereClause) : await countQ;
  const total = Number(countRow?.total || 0);
  const totalPages = total === 0 ? 1 : Math.ceil(total / limit);
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * limit;

  const baseMoveQ = db.select().from(stockMovements);
  const moveQ = whereClause ? baseMoveQ.where(whereClause) : baseMoveQ;

  const [allProducts, batchRows, movementRows] = await Promise.all([
    pgListProducts(false),
    db.select().from(inventoryBatches).orderBy(asc(inventoryBatches.expiryDate)).limit(200),
    moveQ.orderBy(desc(stockMovements.createdAt)).limit(limit).offset(offset),
  ]);

  return {
    products: allProducts,
    batches: batchRows.map((b) => ({
      id: b.id,
      productId: b.productId,
      quantity: Number(b.quantity),
      expiryDate: b.expiryDate,
      costPriceHalalas: Number(b.costPrice || 0),
      createdAt: b.createdAt ? new Date(b.createdAt).toISOString() : new Date().toISOString(),
    })),
    movementsPage: {
      items: movementRows.map((m) => ({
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
      })),
      total,
      page: safePage,
      limit,
      totalPages,
    },
  };
}

export async function pgAdminAddInventoryBatch(
  data: {
    productId: string;
    quantity: number;
    expiryDate: string;
    costPriceHalalas: number;
    reason?: string;
  },
  actorId?: unknown,
) {
  if (!UUID_RE.test(data.productId)) {
    throw Object.assign(new Error("معرّف المنتج غير صالح"), { status: 400 });
  }
  const qty = Number(data.quantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw Object.assign(new Error("الكمية يجب أن تكون أكبر من صفر"), { status: 400 });
  }
  const cost = Math.max(0, Math.round(Number(data.costPriceHalalas || 0)));
  const expiryDate = String(data.expiryDate || "").trim() || futureDateIso(14);

  const db = getDb();
  return db.transaction(async (tx) => {
    const [prod] = await tx
      .select()
      .from(products)
      .where(eq(products.id, data.productId))
      .for("update")
      .limit(1);
    if (!prod) throw Object.assign(new Error("المنتج غير موجود"), { status: 404 });

    const prevActual = Number(prod.stockActual || 0);
    const nextActual = Number((prevActual + qty).toFixed(3));
    const qtyStr = qty.toFixed(3);

    const [batch] = await tx
      .insert(inventoryBatches)
      .values({
        productId: prod.id,
        quantity: qtyStr,
        expiryDate,
        costPrice: cost,
      })
      .returning();

    const nextNearestExpiry =
      !prod.expiryDate || expiryDate < prod.expiryDate ? expiryDate : prod.expiryDate;

    await tx
      .update(products)
      .set({
        stockActual: nextActual.toFixed(3),
        expiryDate: nextNearestExpiry,
        updatedAt: new Date(),
      })
      .where(eq(products.id, prod.id));

    await tx.insert(stockMovements).values({
      productId: prod.id,
      type: "purchase_receive",
      quantityChange: qtyStr,
      stockBefore: prevActual.toFixed(3),
      stockAfter: nextActual.toFixed(3),
      reason: data.reason?.trim() || `استلام دفعة جديدة (انتهاء ${expiryDate})`,
      actor: String(actorId || "admin"),
    });

    await recordAuditLog(tx, {
      userId: actorId,
      action: "INVENTORY_BATCH_ADDED",
      entity: "inventory_batches",
      entityId: batch.id,
      newValues: {
        productId: prod.id,
        quantity: qty,
        expiryDate,
        costPriceHalalas: cost,
        stockAfter: nextActual,
      },
    });

    return {
      id: batch.id,
      productId: batch.productId,
      quantity: Number(batch.quantity),
      expiryDate: batch.expiryDate,
      costPriceHalalas: Number(batch.costPrice),
      stockAfter: nextActual,
    };
  });
}

export async function pgAdminDeleteUser(targetId: string, actorId?: unknown) {
  if (!UUID_RE.test(targetId)) {
    throw Object.assign(new Error("معرّف المستخدم غير صالح"), { status: 400 });
  }
  if (String(actorId || "") === targetId) {
    throw Object.assign(new Error("لا يمكن حذف حسابك النشط حالياً"), { status: 400 });
  }

  const db = getDb();
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: users.id, email: users.email, role: users.role })
      .from(users)
      .where(eq(users.id, targetId))
      .limit(1);
    if (!existing) throw Object.assign(new Error("المستخدم غير موجود"), { status: 404 });

    const linkedOrder = await tx
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.customerId, targetId))
      .limit(1);
    if (linkedOrder.length > 0) {
      throw Object.assign(
        new Error("لا يمكن حذف حساب مرتبط بطلبات سابقة؛ يمكنك تعطيله بدلاً من الحذف"),
        { status: 409 },
      );
    }

    await tx.delete(users).where(eq(users.id, targetId));
    await recordAuditLog(tx, {
      userId: actorId,
      action: "USER_DELETED",
      entity: "users",
      entityId: targetId,
      oldValues: { email: existing.email, role: existing.role },
    });

    return { ok: true };
  });
}

export async function pgAdminGetUserAuditLogs(targetUserId: string) {
  if (!UUID_RE.test(targetUserId)) return [];
  const db = getDb();
  const rows = await db
    .select({
      id: auditLogs.id,
      userId: auditLogs.userId,
      action: auditLogs.action,
      entity: auditLogs.entity,
      entityId: auditLogs.entityId,
      oldValues: auditLogs.oldValues,
      newValues: auditLogs.newValues,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .where(
      or(
        eq(auditLogs.userId, targetUserId),
        and(eq(auditLogs.entity, "users"), eq(auditLogs.entityId, targetUserId)),
      )!,
    )
    .orderBy(desc(auditLogs.createdAt))
    .limit(50);

  return rows.map((r) => ({
    ...r,
    createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
  }));
}

export async function pgAdminListBackups() {
  const db = getDb();
  const rows = await db
    .select({
      id: auditLogs.id,
      userId: auditLogs.userId,
      userEmail: users.email,
      action: auditLogs.action,
      entityId: auditLogs.entityId,
      newValues: auditLogs.newValues,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .leftJoin(users, eq(auditLogs.userId, users.id))
    .where(inArray(auditLogs.action, ["cron_backup_completed", "manual_backup_completed"]))
    .orderBy(desc(auditLogs.createdAt))
    .limit(25);

  return rows.map((r) => ({
    id: r.id,
    backupId: r.entityId,
    type: r.action === "manual_backup_completed" ? "يدوي" : "مجدول",
    actorEmail: r.userEmail || "النظام",
    createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
    ...(r.newValues && typeof r.newValues === "object" ? r.newValues : {}),
  }));
}

export async function pgAdminTriggerManualBackup(actorId?: unknown) {
  const db = getDb();
  const now = new Date();
  const [
    rolesRows,
    settingsRows,
    categoriesRows,
    productsRows,
    batchesRows,
    promotionsRows,
    ordersRows,
    orderItemsRows,
    statusHistoryRows,
    stockMovementsRows,
  ] = await Promise.all([
    db.select().from(roles),
    db.select().from(storeSettings),
    db.select().from(categories),
    db.select().from(products),
    db.select().from(inventoryBatches),
    db.select().from(promotions),
    db.select().from(orders),
    db.select().from(orderItems),
    db.select().from(orderStatusHistory),
    db.select().from(stockMovements),
  ]);

  const snapshot = {
    schemaVersion: "1.0",
    createdAt: now.toISOString(),
    excludedSensitiveTables: ["users.password_hash", "password_reset_tokens", "rate_limits"],
    tables: {
      roles: rolesRows,
      store_settings: settingsRows,
      categories: categoriesRows,
      products: productsRows,
      inventory_batches: batchesRows,
      promotions: promotionsRows,
      orders: ordersRows,
      order_items: orderItemsRows,
      order_status_history: statusHistoryRows,
      stock_movements: stockMovementsRows,
    },
  };

  const counts = Object.fromEntries(
    Object.entries(snapshot.tables).map(([table, rows]) => [table, rows.length]),
  );

  const dateStamp = now.toISOString().replace(/[:.]/g, "-");
  const objectPath = `manual/fresh-backup-${dateStamp}.json`;
  const snapshotJson = JSON.stringify(snapshot, null, 2);

  const supaUrl = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "") || "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";
  const backupBucket = process.env.SUPABASE_BACKUP_BUCKET?.trim() || "backups";

  let storageUploaded = false;
  let storageWarning: string | null = null;
  if (supaUrl && serviceRoleKey) {
    try {
      const uploadRes = await fetch(
        `${supaUrl}/storage/v1/object/${encodeURIComponent(backupBucket)}/${objectPath
          .split("/")
          .map((seg) => encodeURIComponent(seg))
          .join("/")}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${serviceRoleKey}`,
            apikey: serviceRoleKey,
            "Content-Type": "application/json",
            "x-upsert": "true",
          },
          body: snapshotJson,
        },
      );
      if (uploadRes.ok) {
        storageUploaded = true;
      } else {
        storageWarning = `BACKUP_UPLOAD_HTTP_${uploadRes.status}`;
      }
    } catch {
      storageWarning = "BACKUP_UPLOAD_FAILED";
    }
  } else {
    storageWarning = "BACKUP_STORAGE_NOT_CONFIGURED";
  }

  await recordAuditLog(db, {
    userId: actorId,
    action: "manual_backup_completed",
    entity: "system",
    entityId: objectPath,
    newValues: {
      storageUploaded,
      storageBucket: storageUploaded ? backupBucket : null,
      storageWarning,
      counts,
    },
  });

  return {
    backupId: objectPath,
    createdAt: now.toISOString(),
    storageUploaded,
    storageBucket: storageUploaded ? backupBucket : null,
    storageWarning,
    counts,
    snapshotJson,
  };
}

export async function pgAdminImportProductsCsv(
  rows: Array<{
    name: string;
    nameEn?: string;
    categoryId: string;
    priceHalalas: number;
    salePriceHalalas?: number | null;
    unit: string;
    unitLabel: string;
    step: number;
    stock: number;
    active?: boolean;
    description?: string;
    expiryDate?: string;
    image?: string;
  }>,
  actorId?: unknown,
) {
  let importedCount = 0;
  let updatedCount = 0;
  const db = getDb();
  const existingProducts = await db
    .select({ id: products.id, name: products.name })
    .from(products);
  const byName = new Map(existingProducts.map((p) => [p.name.trim(), p.id]));

  for (const row of rows) {
    const cleanName = row.name.trim();
    const existingId = byName.get(cleanName);
    if (existingId) {
      await pgAdminUpdateProduct(existingId, row, actorId);
      updatedCount += 1;
    } else {
      const created = await pgAdminCreateProduct(row, actorId);
      byName.set(cleanName, created.id);
      importedCount += 1;
    }
  }

  await recordAuditLog(db, {
    userId: actorId,
    action: "PRODUCTS_CSV_IMPORTED",
    entity: "products",
    entityId: "bulk_csv",
    newValues: { importedCount, updatedCount, totalProcessed: rows.length },
  });

  return { importedCount, updatedCount };
}

export async function pgSeedDemoOrders(actorId?: unknown) {
  const { runSeedDemoOrders } = await import("../db/seed-orders.ts");
  return runSeedDemoOrders(getDb(), toUuidOrNull(actorId));
}

