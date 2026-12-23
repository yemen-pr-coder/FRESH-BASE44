import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { adminListBackups } from "@/lib/server-fns";
import { requirePermissionAccess } from "@/lib/adminGate";
import { PERMISSIONS } from "@/lib/rbac";
import { AdminPageSkeleton } from "@/components/admin/AdminUi";

export const Route = createFileRoute("/admin/backup")({
  head: () => ({ meta: [{ title: "FRESH — النسخ الاحتياطي" }] }),
  beforeLoad: requirePermissionAccess(PERMISSIONS.SETTINGS_EDIT),
  loader: async () => ({ backups: await adminListBackups() }),
  pendingComponent: AdminPageSkeleton,
  component: lazyRouteComponent(
    () => import("@/components/admin/screens/BackupScreen"),
    "BackupScreen",
  ),
});
