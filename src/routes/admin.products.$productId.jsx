import { createFileRoute, lazyRouteComponent, notFound } from "@tanstack/react-router";
import { adminListProducts, adminListCategories } from "@/lib/server-fns";
import { requirePermissionAccess } from "@/lib/adminGate";
import { PERMISSIONS } from "@/lib/rbac";

export const Route = createFileRoute("/admin/products/$productId")({
  head: () => ({ meta: [{ title: "FRESH — تعديل المنتج" }] }),
  beforeLoad: requirePermissionAccess(PERMISSIONS.PRODUCTS_EDIT),
  loader: async ({ params }) => {
    const [products, categories] = await Promise.all([
      adminListProducts(),
      adminListCategories(),
    ]);
    const product = products.find((p) => p.id === params.productId);
    if (!product) throw notFound();
    return { product, categories };
  },
  component: lazyRouteComponent(
    () => import("@/components/admin/screens/EditProductScreen"),
    "EditProductScreen",
  ),
});
