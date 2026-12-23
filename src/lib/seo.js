import { resolveMediaUrl } from "@/lib/mediaUrl";

export const SITE_NAME = "FRESH";
export const SITE_DEFAULT_TITLE = "FRESH — فواكه وخضروات طازجة يومياً في السعودية";
export const SITE_DEFAULT_DESCRIPTION =
  "تسوّق الفواكه والخضروات والتمور والورقيات الطازجة يومياً من FRESH مع تغليف مبرد، أسعار معلنة بالريال السعودي، وخيار الدفع عند الاستلام.";

export const PUBLIC_CACHE_HEADERS = {
  "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
};

/**
 * Resolves a deterministic site origin shared cleanly between SSR and hydration.
 */
export function getSiteOrigin() {
  const vercelProdHost =
    typeof process !== "undefined" && process.env?.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${String(process.env.VERCEL_PROJECT_PRODUCTION_URL).replace(/^https?:\/\//i, "")}`
      : "";
  const configured =
    (typeof import.meta !== "undefined" && import.meta.env?.VITE_SITE_URL) ||
    (typeof process !== "undefined" && process.env?.APP_URL) ||
    vercelProdHost ||
    (typeof window !== "undefined" && window.location?.origin) ||
    "https://fresh.sa";
  const raw = String(configured).trim().replace(/\/+$/, "");
  if (!raw) return "https://fresh.sa";
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

export function normalizeCanonicalPath(path = "/") {
  if (!path || path === "/") return "/";
  return path.startsWith("/") ? path : `/${path}`;
}

export function escapeXml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Builds TanStack Router `head()` metadata + canonical + OpenGraph + Twitter + JSON-LD.
 */
export function buildSeoHead({
  title = SITE_DEFAULT_TITLE,
  description = SITE_DEFAULT_DESCRIPTION,
  path = "/",
  type = "website",
  image,
  noIndex = false,
  jsonLd = [],
} = {}) {
  const origin = getSiteOrigin();
  const canonicalUrl = `${origin}${normalizeCanonicalPath(path)}`;
  const meta = [
    { title },
    { name: "description", content: description },
    { property: "og:type", content: type },
    { property: "og:site_name", content: SITE_NAME },
    { property: "og:locale", content: "ar_SA" },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: canonicalUrl },
    { name: "twitter:card", content: image ? "summary_large_image" : "summary" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
  ];

  if (image) {
    const resolvedImage = resolveMediaUrl(image);
    const absImage = resolvedImage.startsWith("http")
      ? resolvedImage
      : `${origin}${resolvedImage.startsWith("/") ? "" : "/"}${resolvedImage}`;
    meta.push({ property: "og:image", content: absImage });
    meta.push({ name: "twitter:image", content: absImage });
  }

  if (noIndex) {
    meta.push({ name: "robots", content: "noindex, nofollow" });
  } else {
    meta.push({
      name: "robots",
      content: "index, follow, max-image-preview:large, max-snippet:-1",
    });
  }

  const ldList = Array.isArray(jsonLd) ? jsonLd.filter(Boolean) : [jsonLd].filter(Boolean);
  for (const schemaObj of ldList) {
    meta.push({ "script:ld+json": schemaObj });
  }

  return {
    meta,
    links: [{ rel: "canonical", href: canonicalUrl }],
  };
}

export function buildOrganizationJsonLd() {
  const origin = getSiteOrigin();
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE_NAME,
    url: origin,
    description: SITE_DEFAULT_DESCRIPTION,
    areaServed: "SA",
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer service",
      email: "care@fresh.sa",
      availableLanguage: ["Arabic", "English"],
    },
  };
}

export function buildWebsiteJsonLd() {
  const origin = getSiteOrigin();
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: origin,
    inLanguage: "ar",
    potentialAction: {
      "@type": "SearchAction",
      target: `${origin}/search?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };
}

export function buildBreadcrumbJsonLd(items = []) {
  const origin = getSiteOrigin();
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: `${origin}${normalizeCanonicalPath(item.path)}`,
    })),
  };
}

export function buildProductJsonLd(product, categoryName) {
  if (!product) return null;
  const origin = getSiteOrigin();
  const priceSar = (Number(product.priceHalalas || 0) / 100).toFixed(2);
  const inStock = Number(product.stock || 0) > 0;
  const productUrl = `${origin}/product/${encodeURIComponent(product.id)}`;

  const ld = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description:
      product.description ||
      `${product.name} طازج مختار يومياً بوحدة ${product.unitLabel || "كجم"} من متجر FRESH.`,
    sku: product.id,
    brand: {
      "@type": "Brand",
      name: SITE_NAME,
    },
    category: categoryName || product.categoryId || "فواكه وخضروات",
    offers: {
      "@type": "Offer",
      url: productUrl,
      priceCurrency: "SAR",
      price: priceSar,
      availability: inStock
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
    },
  };

  if (product.image) {
    const resolvedImage = resolveMediaUrl(product.image);
    ld.image = resolvedImage.startsWith("http")
      ? [resolvedImage]
      : [`${origin}${resolvedImage.startsWith("/") ? "" : "/"}${resolvedImage}`];
  }

  return ld;
}
