import { queryOptions } from "@tanstack/react-query";
import {
  getProduct,
  getStoreSettings,
  listActivePromotions,
  listCategories,
  listStorefrontProducts,
  getPaymentCapabilities,
} from "@/lib/server-fns";
import { CATEGORIES, PRODUCTS, PROMO_IMAGE } from "@/lib/demoData";
import { DEFAULT_STORE_SETTINGS } from "@/lib/adminValidation";

const QUERY_TIMEOUT_MS = 10_000;
const STOREFRONT_STALE_TIME_MS = 60_000;
const STOREFRONT_GC_TIME_MS = 10 * 60_000;

export function withStorefrontTimeout(promise, label = "Storefront request") {
  let timer;
  promise.catch(() => {});
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`${label} timed out after ${QUERY_TIMEOUT_MS}ms`));
      }, QUERY_TIMEOUT_MS);
    }),
  ]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

export function buildFallbackProducts() {
  return PRODUCTS.filter((p) => p.available !== false).map((p) => ({
    ...p,
    variantImages: p.variantImages || {},
    active: true,
    stock: 25,
  }));
}

export function buildFallbackCategories() {
  return CATEGORIES.map((c, idx) => ({
    id: c.id,
    slug: c.id,
    name: c.name,
    emoji: c.emoji,
    active: true,
    sortOrder: idx,
  }));
}

export function buildFallbackPromotions() {
  if (!PROMO_IMAGE) return [];
  return [
    {
      id: "promo-fallback",
      title: "عروض موسمية طازجة",
      subtitle: "خصومات على الفواكه والخضروات والورقيات المنتقاة يومياً",
      badge: "عرض خاص",
      image: PROMO_IMAGE,
      discountPercent: 15,
      active: true,
    },
  ];
}

export function buildFallbackStoreSettings() {
  return { ...DEFAULT_STORE_SETTINGS };
}

export const storefrontProductsQueryOptions = () =>
  queryOptions({
    queryKey: ["storefront", "products"],
    queryFn: async () => {
      try {
        return await withStorefrontTimeout(listStorefrontProducts(), "listStorefrontProducts");
      } catch (err) {
        console.warn("[FRESH] Products query fallback:", err?.message || "Database unavailable");
        return buildFallbackProducts();
      }
    },
    staleTime: STOREFRONT_STALE_TIME_MS,
    gcTime: STOREFRONT_GC_TIME_MS,
  });

export const storefrontCategoriesQueryOptions = () =>
  queryOptions({
    queryKey: ["storefront", "categories"],
    queryFn: async () => {
      try {
        return await withStorefrontTimeout(listCategories(), "listCategories");
      } catch (err) {
        console.warn("[FRESH] Categories query fallback:", err?.message || "Database unavailable");
        return buildFallbackCategories();
      }
    },
    staleTime: STOREFRONT_STALE_TIME_MS,
    gcTime: STOREFRONT_GC_TIME_MS,
  });

export const storefrontPromotionsQueryOptions = () =>
  queryOptions({
    queryKey: ["storefront", "promotions"],
    queryFn: async () => {
      try {
        return await withStorefrontTimeout(listActivePromotions(), "listActivePromotions");
      } catch (err) {
        console.warn("[FRESH] Promotions query fallback:", err?.message || "Database unavailable");
        return buildFallbackPromotions();
      }
    },
    staleTime: STOREFRONT_STALE_TIME_MS,
    gcTime: STOREFRONT_GC_TIME_MS,
  });

export const storeSettingsQueryOptions = () =>
  queryOptions({
    queryKey: ["storefront", "settings"],
    queryFn: async () => {
      try {
        return await withStorefrontTimeout(getStoreSettings(), "getStoreSettings");
      } catch (err) {
        console.warn("[FRESH] Settings query fallback:", err?.message || "Database unavailable");
        return buildFallbackStoreSettings();
      }
    },
    staleTime: STOREFRONT_STALE_TIME_MS,
    gcTime: STOREFRONT_GC_TIME_MS,
  });

export const paymentCapabilitiesQueryOptions = () =>
  queryOptions({
    queryKey: ["storefront", "payment-capabilities"],
    queryFn: async () => {
      try {
        return await withStorefrontTimeout(getPaymentCapabilities(), "getPaymentCapabilities");
      } catch {
        return { enabled: false, provider: "none" };
      }
    },
    staleTime: 5 * 60_000,
    gcTime: STOREFRONT_GC_TIME_MS,
  });

export async function ensureStorefrontHomeData(queryClient) {
  const [products, categories, promotions, storeSettings] = await Promise.all([
    queryClient.ensureQueryData(storefrontProductsQueryOptions()),
    queryClient.ensureQueryData(storefrontCategoriesQueryOptions()),
    queryClient.ensureQueryData(storefrontPromotionsQueryOptions()),
    queryClient.ensureQueryData(storeSettingsQueryOptions()),
  ]);
  return { products, categories, promotions, storeSettings };
}

export async function ensureStorefrontCatalogData(queryClient) {
  const [products, categories] = await Promise.all([
    queryClient.ensureQueryData(storefrontProductsQueryOptions()),
    queryClient.ensureQueryData(storefrontCategoriesQueryOptions()),
  ]);
  return { products, categories };
}

export async function ensureStorefrontProductDetail(queryClient, id) {
  const cachedList = queryClient.getQueryData(["storefront", "products"]);
  const cachedHit = Array.isArray(cachedList) ? cachedList.find((p) => p.id === id) : null;

  if (cachedHit) {
    return { product: cachedHit, products: cachedList };
  }

  const [product, products] = await Promise.all([
    queryClient.ensureQueryData(
      queryOptions({
        queryKey: ["storefront", "product", id],
        queryFn: () => withStorefrontTimeout(getProduct({ data: { id } }), `getProduct(${id})`),
        staleTime: STOREFRONT_STALE_TIME_MS,
        gcTime: STOREFRONT_GC_TIME_MS,
      }),
    ),
    queryClient.ensureQueryData(storefrontProductsQueryOptions()),
  ]);
  return { product, products };
}
