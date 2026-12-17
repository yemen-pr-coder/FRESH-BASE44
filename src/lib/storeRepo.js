// Unified server-side Store Repository.
// - Uses real PostgreSQL + Drizzle ORM (`DATABASE_URL`) when configured.
// - Falls back to the isolated local in-memory store (`localStore.js`) when
//   no PostgreSQL database is connected.
// - NEVER connects to any external Base44 database or previous agent backend.

import { asc, eq } from "drizzle-orm";
import { localEntities } from "@/lib/localStore";
import { DEFAULT_STORE_SETTINGS } from "@/lib/adminValidation";
import { PRODUCTS as SAMPLE_PRODUCTS } from "@/lib/demoData";

const SAMPLE_BY_NAME = new Map(SAMPLE_PRODUCTS.map((p) => [p.name, p]));

export function hasPostgresDatabase() {
  return Boolean(process.env.DATABASE_URL?.trim());
}

async function pgListActiveCategories() {
  const { getDb } = await import("@/lib/db/index.ts");
  const { categories } = await import("@/lib/db/schema.ts");
  const db = getDb();
  const rows = await db
    .select()
    .from(categories)
    .where(eq(categories.isActive, true))
    .orderBy(asc(categories.name));

  if (!rows.length) return null;

  const EMOJI_MAP = { fruits: "🍎", vegetables: "🥕", greens: "🥬", dates: "🌴" };
  return rows.map((row, idx) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    emoji: EMOJI_MAP[row.slug] || "🧺",
    active: row.isActive,
    sortOrder: idx,
    updated_date: row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString(),
  }));
}

async function pgListActiveProducts() {
  const { getDb } = await import("@/lib/db/index.ts");
  const { categories, products } = await import("@/lib/db/schema.ts");
  const db = getDb();
  const rows = await db
    .select({
      product: products,
      categorySlug: categories.slug,
    })
    .from(products)
    .leftJoin(categories, eq(products.categoryId, categories.id))
    .where(eq(products.isActive, true))
    .orderBy(asc(products.name));

  if (!rows.length) return null;

  return rows.map(({ product, categorySlug }) => {
    const sample = SAMPLE_BY_NAME.get(product.name);
    const stockAvailable = Math.max(
      0,
      Number(product.stockActual || 0) - Number(product.stockReserved || 0),
    );
    return {
      id: product.id,
      name: product.name,
      nameEn: sample?.nameEn || "",
      categoryId: categorySlug || product.categoryId,
      image: sample?.image || "/products/apple.svg",
      unit: sample?.unit || "kg",
      unitLabel: sample?.unitLabel || "الكيلو",
      step: sample?.step || 0.5,
      priceHalalas: product.priceInHalalas,
      stock: stockAvailable,
      active: product.isActive,
      description: product.description || "",
      tags: sample?.tags || ["featured"],
      updated_date: product.updatedAt
        ? new Date(product.updatedAt).toISOString()
        : new Date().toISOString(),
    };
  });
}

async function pgGetStoreSettings() {
  const { getDb } = await import("@/lib/db/index.ts");
  const { storeSettings } = await import("@/lib/db/schema.ts");
  const db = getDb();
  const [row] = await db
    .select()
    .from(storeSettings)
    .where(eq(storeSettings.id, 1))
    .limit(1);

  if (!row) return null;

  return {
    ...DEFAULT_STORE_SETTINGS,
    isOpen: row.isOpen,
    deliveryFeeHalalas: row.deliveryFee,
    vatRate: Number(row.vatRate || 0.15),
    currency: row.currency || "SAR",
  };
}

export async function listActiveCategories() {
  if (hasPostgresDatabase()) {
    try {
      const pgCats = await pgListActiveCategories();
      if (pgCats?.length) return pgCats;
    } catch (err) {
      console.error("PostgreSQL categories read fallback:", err?.message);
    }
  }
  const page = await localEntities.Category.filter(
    { active: true },
    { sort: "sortOrder", limit: 100 },
  );
  return page.items;
}

export async function listActiveProducts() {
  if (hasPostgresDatabase()) {
    try {
      const pgProds = await pgListActiveProducts();
      if (pgProds?.length) return pgProds;
    } catch (err) {
      console.error("PostgreSQL products read fallback:", err?.message);
    }
  }
  const page = await localEntities.Product.filter(
    { active: true },
    { sort: "name", limit: 500 },
  );
  return page.items;
}

export async function getActiveProductById(id) {
  if (hasPostgresDatabase()) {
    try {
      const all = await pgListActiveProducts();
      const found = all?.find((p) => p.id === id);
      if (found) return found;
    } catch (err) {
      console.error("PostgreSQL product get fallback:", err?.message);
    }
  }
  try {
    const p = await localEntities.Product.get(id);
    return p?.active ? p : null;
  } catch (err) {
    if (err?.status === 404) return null;
    throw err;
  }
}

export async function getStoreSettingsRecord() {
  if (hasPostgresDatabase()) {
    try {
      const pgSettings = await pgGetStoreSettings();
      if (pgSettings) return pgSettings;
    } catch (err) {
      console.error("PostgreSQL settings fallback:", err?.message);
    }
  }
  const page = await localEntities.StoreSettings.filter(
    {},
    { sort: "-updated_date", limit: 1 },
  );
  return { ...DEFAULT_STORE_SETTINGS, ...(page.items?.[0] || {}) };
}

export function getStoreEntities() {
  return localEntities;
}
