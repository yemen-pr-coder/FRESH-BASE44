import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { requirePermissionAccess } from "@/lib/adminGate";
import { PERMISSIONS } from "@/lib/rbac";
import { AdminPageSkeleton } from "@/components/admin/AdminUi";

export const Route = createFileRoute("/admin/import-export")({
  head: () => ({ meta: [{ title: "FRESH — استيراد وتصدير المنتجات" }] }),
  beforeLoad: requirePermissionAccess(PERMISSIONS.PRODUCTS_EDIT),
  pendingComponent: AdminPageSkeleton,
  component: lazyRouteComponent(
    () => import("@/components/admin/screens/ImportExportScreen"),
    "ImportExportScreen",
  ),
});
