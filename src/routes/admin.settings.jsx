import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { getStoreSettings } from "@/lib/server-fns";
import { requirePermissionAccess } from "@/lib/adminGate";
import { PERMISSIONS } from "@/lib/rbac";
import { AdminPageSkeleton } from "@/components/admin/AdminUi";

export const Route = createFileRoute("/admin/settings")({
  head: () => ({ meta: [{ title: "FRESH — إعدادات المتجر" }] }),
  beforeLoad: requirePermissionAccess(PERMISSIONS.SETTINGS_EDIT),
  loader: async () => ({ settings: await getStoreSettings() }),
  pendingComponent: AdminPageSkeleton,
  component: lazyRouteComponent(
    () => import("@/components/admin/screens/AdminSettingsScreen"),
    "AdminSettingsScreen",
  ),
});
