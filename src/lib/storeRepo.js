// Unified server-side Store Repository.
// - Uses real PostgreSQL + Drizzle ORM (`DATABASE_URL`) when configured.
// - Falls back to the isolated local in-memory store (`localStore.js`) when
//   no PostgreSQL database is connected.
// - NEVER connects to any external Base44 database or previous agent backend.

import { localEntities } from "@/lib/localStore";
import { DEFAULT_STORE_SETTINGS } from "@/lib/adminValidation";
import { sanitizeDbErrorMessage } from "@/lib/db/index.ts";

export function hasPostgresDatabase() {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export async function listActiveCategories() {
  if (hasPostgresDatabase()) {
    try {
      const { getPostgresSchemaReadiness, pgListCategories } = await import(
        "@/lib/server/pgStore.server.ts"
      );
      const readiness = await getPostgresSchemaReadiness();
      if (readiness.coreReady) {
        return await pgListCategories(true);
      }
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
      const { getPostgresSchemaReadiness, pgListProducts } = await import(
        "@/lib/server/pgStore.server.ts"
      );
      const readiness = await getPostgresSchemaReadiness();
      if (readiness.coreReady) {
        return await pgListProducts(true);
      }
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
    try {
      const { getPostgresSchemaReadiness, pgGetActiveProductById } = await import(
        "@/lib/server/pgStore.server.ts"
      );
      const readiness = await getPostgresSchemaReadiness();
      if (readiness.coreReady) {
        const found = await pgGetActiveProductById(id);
        return found || null;
      }
    } catch (err) {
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
      const { getPostgresSchemaReadiness, pgGetStoreSettings } = await import(
        "@/lib/server/pgStore.server.ts"
      );
      const readiness = await getPostgresSchemaReadiness();
      if (readiness.coreReady) {
        const pgSettings = await pgGetStoreSettings();
        if (pgSettings) return pgSettings;
      }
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
      const { getPostgresSchemaReadiness, pgListPromotions } = await import(
        "@/lib/server/pgStore.server.ts"
      );
      const readiness = await getPostgresSchemaReadiness();
      if (readiness.coreReady && readiness.promotionsReady) {
        return await pgListPromotions(true);
      }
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
