import { createFileRoute } from "@tanstack/react-router";
import { escapeXml } from "@/lib/seo";

const STATIC_PATHS = [
  { path: "/", changefreq: "daily", priority: "1.0" },
  { path: "/categories", changefreq: "daily", priority: "0.9" },
  { path: "/search", changefreq: "daily", priority: "0.7" },
  { path: "/about", changefreq: "monthly", priority: "0.6" },
  { path: "/how-to-shop", changefreq: "monthly", priority: "0.6" },
  { path: "/contact", changefreq: "monthly", priority: "0.6" },
  { path: "/privacy", changefreq: "monthly", priority: "0.4" },
  { path: "/terms", changefreq: "monthly", priority: "0.4" },
  { path: "/shipping-policy", changefreq: "monthly", priority: "0.5" },
  { path: "/returns", changefreq: "monthly", priority: "0.5" },
  { path: "/payment-policy", changefreq: "monthly", priority: "0.5" },
];

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async ({ request, context }) => {
        const origin = new URL(request.url).origin;
        const base44 = context.getBase44();

        const [categoriesPage, productsPage] = await Promise.all([
          base44.entities.Category.filter({ active: true }, { sort: "sortOrder", limit: 200 }),
          base44.entities.Product.filter({ active: true }, { sort: "name", limit: 1000 }),
        ]);

        const nowIso = new Date().toISOString().slice(0, 10);
        const urls = [];

        for (const item of STATIC_PATHS) {
          urls.push({
            loc: `${origin}${item.path}`,
            lastmod: nowIso,
            changefreq: item.changefreq,
            priority: item.priority,
          });
        }

        for (const cat of categoriesPage.items || []) {
          const slug = cat.slug || cat.id;
          if (!slug) continue;
          urls.push({
            loc: `${origin}/category/${encodeURIComponent(slug)}`,
            lastmod: (cat.updated_date || nowIso).slice(0, 10),
            changefreq: "daily",
            priority: "0.8",
          });
        }

        for (const prod of productsPage.items || []) {
          if (!prod.id) continue;
          urls.push({
            loc: `${origin}/product/${encodeURIComponent(prod.id)}`,
            lastmod: (prod.updated_date || nowIso).slice(0, 10),
            changefreq: "daily",
            priority: "0.8",
          });
        }

        const xml = [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
          ...urls.map(
            (u) =>
              `  <url><loc>${escapeXml(u.loc)}</loc><lastmod>${escapeXml(u.lastmod)}</lastmod><changefreq>${escapeXml(u.changefreq)}</changefreq><priority>${escapeXml(u.priority)}</priority></url>`,
          ),
          "</urlset>",
        ].join("\n");

        return new Response(xml, {
          status: 200,
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=300, s-maxage=900, stale-while-revalidate=1800",
          },
        });
      },
    },
  },
});
