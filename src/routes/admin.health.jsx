import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { adminGetHealthStatus } from "@/lib/server-fns";
import { requireAdminAccess } from "@/lib/adminGate";

export const Route = createFileRoute("/admin/health")({
  head: () => ({ meta: [{ title: "FRESH — صحة النظام" }] }),
  beforeLoad: requireAdminAccess,
  loader: async () => ({ health: await adminGetHealthStatus() }),
  component: lazyRouteComponent(
    () => import("@/components/admin/screens/AdminHealthScreen"),
    "AdminHealthScreen",
  ),
});
