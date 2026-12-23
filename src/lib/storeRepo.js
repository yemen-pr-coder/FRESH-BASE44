// Unified server-side Store Repository.
// - Uses real PostgreSQL + Drizzle ORM (`DATABASE_URL`) when configured.
// - Falls back to the isolated local in-memory store (`localStore.js`) when
//   no PostgreSQL database is connected.
// - NEVER connects to any external Base44 database or previous agent backend.

import { localEntities } from "@/lib/localStore";
import { DEFAULT_STORE_SETTINGS } from "@/lib/adminValidation";
import { sanitizeDbErrorMessage, schedulePoolResetOnTimeout, withTimeout } from "@/lib/db/index.ts";

const STOREFRONT_CACHE_TTL_MS = 60_000;
const STOREFRONT_REFRESH_BACKOFF_MS = 30_000;
const STOREFRONT_QUERY_TIMEOUT_MS = 8_000;
const storefrontCache = new Map();
const inFlightReads = new Map();

export function invalidateStorefrontCache(key) {
  if (key) {
    storefrontCache.delete(key);
    inFlightReads.delete(key);
    return;
  }
  storefrontCache.clear();
  inFlightReads.clear();
}

export function resetStorefrontCacheForTests() {
  invalidateStorefrontCache();
}

function startPgRefresh(key, loader, existingCached) {
  const existing = inFlightReads.get(key);
  if (existing) {
    return existing;
  }
  const promise = withTimeout(
    loader,
    STOREFRONT_QUERY_TIMEOUT_MS,
    `Storefront query "${key}" timed out after ${STOREFRONT_QUERY_TIMEOUT_MS}ms`,
  )
    .then((value) => {
      if (value !== undefined) {
        storefrontCache.set(key, { value, expiresAt: Date.now() + STOREFRONT_CACHE_TTL_MS });
        return value;
      }
      return existingCached ? existingCached.value : undefined;
    })
    .catch((err) => {
      if (err?.code === "ETIMEDOUT" || /timed out/i.test(String(err?.message || ""))) {
        schedulePoolResetOnTimeout();
      }
      if (existingCached && existingCached.value !== undefined) {
        storefrontCache.set(key, {
          value: existingCached.value,
          expiresAt: Date.now() + STOREFRONT_REFRESH_BACKOFF_MS,
        });
        return existingCached.value;
      }
      throw err;
    })
    .finally(() => {
      inFlightReads.delete(key);
    });
  inFlightReads.set(key, promise);
  return promise;
}

async function readCachedPg(key, loader) {
  const now = Date.now();
  const cached = storefrontCache.get(key);
  if (cached) {
    if (now < cached.expiresAt) {
      return cached.value;
    }
    // Stale-While-Revalidate: serve the last real PostgreSQL snapshot immediately
    // and refresh in the background so transient DB slowness never blocks SSR or
    // causes cascading 8000ms timeouts across concurrent storefront requests.
    startPgRefresh(key, loader, cached).catch(() => {});
    return cached.value;
  }
  return startPgRefresh(key, loader, null);
}

export function hasPostgresDatabase() {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export async function listActiveCategories() {
  if (hasPostgresDatabase()) {
    try {
      const pgCategories = await readCachedPg("categories", async () => {
        const { getPostgresSchemaReadiness, pgListCategories } = await import(
          "@/lib/server/pgStore.server.ts"
        );
        const readiness = await getPostgresSchemaReadiness();
        if (!readiness.coreReady) return undefined;
        return await pgListCategories(true);
      });
      if (Array.isArray(pgCategories)) return pgCategories;
    } catch (err) {
      console.warn("PostgreSQL categories read fallback:", sanitizeDbErrorMessage(err));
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
      const pgProducts = await readCachedPg("products", async () => {
        const { getPostgresSchemaReadiness, pgListProducts } = await import(
          "@/lib/server/pgStore.server.ts"
        );
        const readiness = await getPostgresSchemaReadiness();
        if (!readiness.coreReady) return undefined;
        return await pgListProducts(true);
      });
      if (Array.isArray(pgProducts)) return pgProducts;
    } catch (err) {
      console.warn("PostgreSQL products read fallback:", sanitizeDbErrorMessage(err));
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
    const cachedProducts = storefrontCache.get("products");
    if (cachedProducts && Date.now() < cachedProducts.expiresAt && Array.isArray(cachedProducts.value)) {
      const hit = cachedProducts.value.find((p) => p.id === id);
      if (hit) return hit;
    }
    try {
      const found = await withTimeout(
        async () => {
          const { getPostgresSchemaReadiness, pgGetActiveProductById } = await import(
            "@/lib/server/pgStore.server.ts"
          );
          const readiness = await getPostgresSchemaReadiness();
          if (!readiness.coreReady) return undefined;
          return (await pgGetActiveProductById(id)) || null;
        },
        STOREFRONT_QUERY_TIMEOUT_MS,
        `Storefront product lookup "${id}" timed out after ${STOREFRONT_QUERY_TIMEOUT_MS}ms`,
      );
      if (found !== undefined) return found;
    } catch (err) {
      if (err?.code === "ETIMEDOUT" || /timed out/i.test(String(err?.message || ""))) {
        schedulePoolResetOnTimeout();
      }
      console.warn("PostgreSQL product get fallback:", sanitizeDbErrorMessage(err));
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
      const cached = await readCachedPg("storeSettings", async () => {
        const { getPostgresSchemaReadiness, pgGetStoreSettings } = await import(
          "@/lib/server/pgStore.server.ts"
        );
        const readiness = await getPostgresSchemaReadiness();
        if (!readiness.coreReady) return undefined;
        const pgSettings = await pgGetStoreSettings();
        return pgSettings || undefined;
      });
      if (cached) return cached;
    } catch (err) {
      console.warn("PostgreSQL settings fallback:", sanitizeDbErrorMessage(err));
    }
  }
  const page = await localEntities.StoreSettings.filter(
    {},
    { sort: "-updated_date", limit: 1 },
  );
  return { ...DEFAULT_STORE_SETTINGS, ...(page.items?.[0] || {}) };
}

export async function listActivePromotionsRecord() {
  if (hasPostgresDatabase()) {
    try {
      const pgPromotions = await readCachedPg("promotions", async () => {
        const { getPostgresSchemaReadiness, pgListPromotions } = await import(
          "@/lib/server/pgStore.server.ts"
        );
        const readiness = await getPostgresSchemaReadiness();
        if (!readiness.coreReady || !readiness.promotionsReady) return undefined;
        return await pgListPromotions(true);
      });
      if (Array.isArray(pgPromotions)) return pgPromotions;
    } catch (err) {
      console.warn("PostgreSQL promotions read fallback:", sanitizeDbErrorMessage(err));
    }
  }
  const page = await localEntities.Promotion.filter(
    { active: true },
    { sort: "-created_date", limit: 20 },
  );
  return page.items;
}

export function getStoreEntities() {
  return localEntities;
}
