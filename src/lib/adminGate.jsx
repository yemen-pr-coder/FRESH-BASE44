import { redirect } from "@tanstack/react-router";
import { authQuery } from "@/lib/AuthContext";
import { UserNotRegistered } from "@/components/auth/UserNotRegistered";
import { DefaultCatchBoundary } from "@/components/DefaultCatchBoundary";
import { ForbiddenScreen } from "@/components/admin/ForbiddenScreen";

class NotRegisteredError extends Error {}
class ForbiddenError extends Error {}

/**
 * beforeLoad for the /admin layout route. Resolves the visitor from the cached
 * auth query, redirects signed-out visitors to /login, and throws a
 * ForbiddenError for signed-in non-admins so they never reach an admin loader.
 * The server-side enforcement lives in the requireAdmin middleware + RLS rules,
 * so this gate is UX, not the security boundary.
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
  if (user.role !== "admin") throw new ForbiddenError("هذه الصفحة مخصصة للمشرفين فقط");
  return { user };
}

export function AdminGateError({ error }) {
  if (error instanceof NotRegisteredError) return <UserNotRegistered />;
  if (error instanceof ForbiddenError) return <ForbiddenScreen />;
  return <DefaultCatchBoundary error={error} />;
}