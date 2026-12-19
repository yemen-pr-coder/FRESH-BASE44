import { redirect } from "@tanstack/react-router";
import { authQuery } from "@/lib/AuthContext";
import { canAccessAdmin, hasPermission } from "@/lib/rbac";
import { UserNotRegistered } from "@/components/auth/UserNotRegistered";
import { DefaultCatchBoundary } from "@/components/DefaultCatchBoundary";
import { ForbiddenScreen } from "@/components/admin/ForbiddenScreen";

class NotRegisteredError extends Error {}
class ForbiddenError extends Error {}

/**
 * beforeLoad for the /admin layout route. Resolves the visitor from the cached
 * auth query, redirects signed-out visitors to /login, and throws a
 * ForbiddenError for users outside admin/manager/staff/viewer.
 * Server-side enforcement lives in requireAdminPanel & requirePermission middleware.
 */
export async function requireAdminAccess({ context, location }) {
  const { user, error } = await context.queryClient.ensureQueryData(authQuery);
  if (!user) {
    if (error?.type === "user_not_registered") throw new NotRegisteredError(error.message);
    throw redirect({
      to: "/login",
      search: { returnTo: location.href, from_url: location.href },
      reloadDocument: true,
    });
  }
  if (!canAccessAdmin(user)) {
    throw new ForbiddenError("هذه الصفحة مخصصة لفريق إدارة المتجر فقط");
  }
  return { user };
}

export function requirePermissionAccess(permission) {
  return async ({ context, location }) => {
    const { user } = await requireAdminAccess({ context, location });
    if (!hasPermission(user, permission)) {
      throw new ForbiddenError(`ليست لديك صلاحية الوصول المطلوبة (${permission})`);
    }
    return { user };
  };
}

export function AdminGateError({ error }) {
  if (error instanceof NotRegisteredError) return <UserNotRegistered />;
  if (error instanceof ForbiddenError) return <ForbiddenScreen />;
  return <DefaultCatchBoundary error={error} />;
}