import { describe, it, expect } from "vitest";
import {
  buildBreadcrumbJsonLd,
  buildProductJsonLd,
  buildSeoHead,
  escapeXml,
  getSiteOrigin,
} from "@/lib/seo";

describe("SEO utilities", () => {
  it("escapes XML special characters safely", () => {
    expect(escapeXml(`تفاح & موز <"طازج"> '100%'`)).toBe(
      "تفاح &amp; موز &lt;&quot;طازج&quot;&gt; &apos;100%&apos;"
    );
  });

  it("builds canonical, OpenGraph, Twitter, and robots meta tags", () => {
    const origin = getSiteOrigin();
    const head = buildSeoHead({
      title: "FRESH — فواكه طازجة",
      description: "وصف اختباري",
      path: "/categories",
    });

    expect(head.links).toEqual([
      { rel: "canonical", href: `${origin}/categories` },
    ]);
    expect(head.meta.find((m) => m.title)?.title).toBe("FRESH — فواكه طازجة");
    expect(head.meta.find((m) => m.name === "robots")?.content).toContain("index, follow");
    expect(head.meta.find((m) => m.property === "og:locale")?.content).toBe("ar_SA");
  });

  it("marks private or query pages as noindex when noIndex is true", () => {
    const head = buildSeoHead({
      title: "بحث",
      path: "/search",
      noIndex: true,
    });
    expect(head.meta.find((m) => m.name === "robots")?.content).toBe("noindex, nofollow");
  });

  it("builds Product JSON-LD in SAR with InStock / OutOfStock availability", () => {
    const origin = getSiteOrigin();
    const inStockLd = buildProductJsonLd({
      id: "prod-1",
      name: "تفاح أحمر",
      unitLabel: "كجم",
      priceHalalas: 1450,
      stock: 12,
      categoryId: "fruits",
      image: "/images/apple.jpg",
    });

    expect(inStockLd["@type"]).toBe("Product");
    expect(inStockLd.offers.priceCurrency).toBe("SAR");
    expect(inStockLd.offers.price).toBe("14.50");
    expect(inStockLd.offers.availability).toBe("https://schema.org/InStock");
    expect(inStockLd.image).toEqual([`${origin}/images/apple.jpg`]);

    const outOfStockLd = buildProductJsonLd({
      id: "prod-2",
      name: "مانجو",
      priceHalalas: 2200,
      stock: 0,
    });
    expect(outOfStockLd.offers.availability).toBe("https://schema.org/OutOfStock");
  });

  it("builds BreadcrumbList JSON-LD items with 1-based positions", () => {
    const origin = getSiteOrigin();
    const crumbs = buildBreadcrumbJsonLd([
      { name: "الرئيسية", path: "/" },
      { name: "الفئات", path: "/categories" },
    ]);
    expect(crumbs["@type"]).toBe("BreadcrumbList");
    expect(crumbs.itemListElement).toHaveLength(2);
    expect(crumbs.itemListElement[0].position).toBe(1);
    expect(crumbs.itemListElement[1].item).toBe(`${origin}/categories`);
  });

  it("normalizes host-only APP_URL / VERCEL_PROJECT_PRODUCTION_URL to https:// origin", () => {
    const prevApp = process.env.APP_URL;
    const prevVercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    try {
      process.env.APP_URL = "fresh-base-44.vercel.app/";
      expect(getSiteOrigin()).toBe("https://fresh-base-44.vercel.app");
      delete process.env.APP_URL;
      process.env.VERCEL_PROJECT_PRODUCTION_URL = "fresh-base-44.vercel.app";
      expect(getSiteOrigin()).toBe("https://fresh-base-44.vercel.app");
    } finally {
      if (prevApp === undefined) delete process.env.APP_URL;
      else process.env.APP_URL = prevApp;
      if (prevVercel === undefined) delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
      else process.env.VERCEL_PROJECT_PRODUCTION_URL = prevVercel;
    }
  });
});
