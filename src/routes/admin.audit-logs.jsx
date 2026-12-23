import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { adminListAuditLogs, adminListUsers } from "@/lib/server-fns";
import { requirePermissionAccess } from "@/lib/adminGate";
import { PERMISSIONS } from "@/lib/rbac";
import { AdminPageSkeleton } from "@/components/admin/AdminUi";

export const Route = createFileRoute("/admin/audit-logs")({
  head: () => ({ meta: [{ title: "FRESH — سجل النشاط" }] }),
  beforeLoad: requirePermissionAccess(PERMISSIONS.SETTINGS_EDIT),
  validateSearch: (search) => ({
    page: Math.max(1, Number(search?.page) || 1),
    entity: typeof search?.entity === "string" && search.entity ? search.entity : "all",
    action: typeof search?.action === "string" && search.action ? search.action : "all",
    userId: typeof search?.userId === "string" && search.userId ? search.userId : "all",
    dateFrom: typeof search?.dateFrom === "string" ? search.dateFrom : "",
    dateTo: typeof search?.dateTo === "string" ? search.dateTo : "",
  }),
  loaderDeps: ({ search }) => search,
  loader: async ({ deps }) => {
    const [logsPage, users] = await Promise.all([
      adminListAuditLogs({
        data: {
          page: deps.page,
          limit: 25,
          entity: deps.entity !== "all" ? deps.entity : undefined,
          action: deps.action !== "all" ? deps.action : undefined,
          userId: deps.userId !== "all" ? deps.userId : undefined,
          dateFrom: deps.dateFrom || undefined,
          dateTo: deps.dateTo || undefined,
        },
      }),
      adminListUsers().catch(() => []),
    ]);
    return { logsPage, users };
  },
  pendingComponent: AdminPageSkeleton,
  component: lazyRouteComponent(
    () => import("@/components/admin/screens/AuditLogsScreen"),
    "AuditLogsScreen",
  ),
});
