import { Outlet, useLocation } from "@tanstack/react-router";
import { AdminLayout } from "@/components/admin/AdminLayout";

export function AdminRouteShell() {
  const { pathname } = useLocation();
  if (pathname === "/admin/setup") {
    return <Outlet />;
  }
  return <AdminLayout />;
}
