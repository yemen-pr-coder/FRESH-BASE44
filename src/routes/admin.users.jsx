import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { adminListUsers } from "@/lib/server-fns";
import { requirePermissionAccess } from "@/lib/adminGate";
import { PERMISSIONS } from "@/lib/rbac";

export const Route = createFileRoute("/admin/users")({
  head: () => ({ meta: [{ title: "FRESH — المستخدمون والصلاحيات" }] }),
  beforeLoad: requirePermissionAccess(PERMISSIONS.USERS_MANAGE),
  loader: async () => ({ users: await adminListUsers() }),
  component: lazyRouteComponent(
    () => import("@/components/admin/screens/UsersRbacScreen"),
    "UsersRbacScreen",
  ),
});
