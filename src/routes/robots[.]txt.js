import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/robots.txt")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const origin = new URL(request.url).origin;
        const body = [
          "User-agent: *",
          "Allow: /",
          "Allow: /categories",
          "Allow: /category/",
          "Allow: /product/",
          "Allow: /about",
          "Allow: /how-to-shop",
          "Allow: /contact",
          "Allow: /privacy",
          "Allow: /terms",
          "Allow: /shipping-policy",
          "Allow: /returns",
          "Allow: /payment-policy",
          "Disallow: /admin",
          "Disallow: /cart",
          "Disallow: /checkout",
          "Disallow: /orders",
          "Disallow: /profile",
          "Disallow: /settings",
          "Disallow: /login",
          "Disallow: /register",
          "Disallow: /forgot-password",
          "Disallow: /reset-password",
          "Disallow: /api/itime",
          "",
          `Sitemap: ${origin}/sitemap.xml`,
        ].join("\n");

        return new Response(body, {
          status: 200,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, max-age=300, s-maxage=3600",
          },
        });
      },
    },
  },
});
