import { createFileRoute } from "@tanstack/react-router";
import { AdminLayout } from "@/components/admin/AdminLayout";
import { requireAdminAccess, AdminGateError } from "@/lib/adminGate";

export const Route = createFileRoute("/admin")({
  ssr: false,
  beforeLoad: requireAdminAccess,
  errorComponent: AdminGateError,
  component: AdminLayout,
});