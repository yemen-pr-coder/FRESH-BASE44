import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { QueryClient } from "@tanstack/react-query";
import {
  buildFallbackProducts,
  ensureStorefrontProductDetail,
} from "../storefrontQueries.js";

describe("Storefront loading & navigation performance invariants", () => {
  it("serves /products/dates.svg locally as a valid SVG so home preloads never 404", () => {
    const svgPath = path.resolve(process.cwd(), "public/products/dates.svg");
    expect(fs.existsSync(svgPath)).toBe(true);
    const content = fs.readFileSync(svgPath, "utf8");
    expect(content).toContain("<svg");
    expect(content.length).toBeGreaterThan(200);
  });

  it("resolves product detail from warm React Query products cache without an extra RPC call", async () => {
    const qc = new QueryClient();
    const fallbackProducts = buildFallbackProducts();
    const target = fallbackProducts[0];
    qc.setQueryData(["storefront", "products"], fallbackProducts);

    const result = await ensureStorefrontProductDetail(qc, target.id);
    expect(result.product?.id).toBe(target.id);
    expect(result.products).toBe(fallbackProducts);
  });

  it("avoids heavy CSS smooth-scroll route delays, 3D preserve layers, and infinite float loops", () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), "src/index.css"), "utf8");
    expect(css).not.toContain("transform-style: preserve-3d");
    expect(css).not.toContain("fresh-float");
    expect(css).toContain("scroll-behavior: auto;");
    expect(css).toContain(".fresh-section-defer");
  });

  it("defers orders syncing until an orders/notifications page requests it", () => {
    const ordersCtx = fs.readFileSync(path.resolve(process.cwd(), "src/lib/ordersContext.jsx"), "utf8");
    expect(ordersCtx).toContain("ensureOrdersLoaded");
    expect(ordersCtx).toContain("inFlightRefreshRef");
    expect(ordersCtx).not.toMatch(/useEffect\(\(\)\s*=>\s*\{\s*refreshOrders\(\)/);
  });
});
