import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { adminListCategories, adminListProducts } from "@/lib/server-fns";

export const Route = createFileRoute("/admin/categories")({
  head: () => ({ meta: [{ title: "FRESH — الفئات" }] }),
  loader: async () => {
    const [categories, products] = await Promise.all([
      adminListCategories(),
      adminListProducts(),
    ]);
    return { categories, products };
  },
  component: lazyRouteComponent(
    () => import("@/components/admin/screens/CategoriesScreen"),
    "CategoriesScreen",
  ),
});
