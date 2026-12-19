import { createFileRoute } from "@tanstack/react-router";
import { escapeXml, SITE_NAME } from "@/lib/seo";
import { resolveMediaUrl } from "@/lib/mediaUrl";
import { listActiveProducts } from "@/lib/storeRepo";

export const Route = createFileRoute("/api/feeds/merchant.xml")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const origin = new URL(request.url).origin;
        const products = await listActiveProducts();

        const itemsXml = (products || []).map((p) => {
          const link = `${origin}/product/${encodeURIComponent(p.id)}`;
          const resolvedImage = resolveMediaUrl(p.image);
          const imageLink = resolvedImage
            ? resolvedImage.startsWith("http")
              ? resolvedImage
              : `${origin}${resolvedImage.startsWith("/") ? "" : "/"}${resolvedImage}`
            : "";
          const priceSar = `${(Number(p.priceHalalas || 0) / 100).toFixed(2)} SAR`;
          const availability = Number(p.stock || 0) > 0 ? "in_stock" : "out_of_stock";
          const description =
            p.description || `${p.name} طازج بوحدة ${p.unitLabel || "كجم"} من ${SITE_NAME}`;

          return [
            "    <item>",
            `      <g:id>${escapeXml(p.id)}</g:id>`,
            `      <g:title>${escapeXml(p.name)}</g:title>`,
            `      <g:description>${escapeXml(description)}</g:description>`,
            `      <g:link>${escapeXml(link)}</g:link>`,
            imageLink ? `      <g:image_link>${escapeXml(imageLink)}</g:image_link>` : "",
            `      <g:availability>${availability}</g:availability>`,
            `      <g:price>${escapeXml(priceSar)}</g:price>`,
            `      <g:brand>${escapeXml(SITE_NAME)}</g:brand>`,
            "      <g:condition>new</g:condition>",
            "      <g:identifier_exists>false</g:identifier_exists>",
            "    </item>",
          ]
            .filter(Boolean)
            .join("\n");
        });

        const feedXml = [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
          "  <channel>",
          `    <title>${escapeXml(SITE_NAME)} — كتالوج المنتجات الطازجة</title>`,
          `    <link>${escapeXml(origin)}</link>`,
          "    <description>خلاصة Google Merchant Center لمنتجات متجر FRESH</description>",
          ...itemsXml,
          "  </channel>",
          "</rss>",
        ].join("\n");

        return new Response(feedXml, {
          status: 200,
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=300, s-maxage=900",
          },
        });
      },
    },
  },
});
