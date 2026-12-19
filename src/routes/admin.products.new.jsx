import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { adminListCategories } from "@/lib/server-fns";
import { requirePermissionAccess } from "@/lib/adminGate";
import { PERMISSIONS } from "@/lib/rbac";

export const Route = createFileRoute("/admin/products/new")({
  head: () => ({ meta: [{ title: "FRESH — منتج جديد" }] }),
  beforeLoad: requirePermissionAccess(PERMISSIONS.PRODUCTS_CREATE),
  loader: async () => ({ categories: await adminListCategories() }),
  component: lazyRouteComponent(
    () => import("@/components/admin/screens/NewProductScreen"),
    "NewProductScreen",
  ),
});
