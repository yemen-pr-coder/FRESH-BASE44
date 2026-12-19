import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { adminListProducts, adminListCategories } from "@/lib/server-fns";

export const Route = createFileRoute("/admin/products/")({
  head: () => ({ meta: [{ title: "FRESH — المنتجات" }] }),
  loader: async () => {
    const [products, categories] = await Promise.all([
      adminListProducts(),
      adminListCategories(),
    ]);
    return { products, categories };
  },
  component: lazyRouteComponent(
    () => import("@/components/admin/screens/ProductsScreen"),
    "ProductsScreen",
  ),
});
