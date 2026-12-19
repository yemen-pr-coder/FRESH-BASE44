import { createMiddleware } from "@tanstack/react-start";
import { getRequest, setResponseHeaders, setResponseStatus } from "@tanstack/react-start/server";
import { getSessionFromRequest } from "@/lib/session.server";
import { getStoreEntities } from "@/lib/storeRepo";
import { canAccessAdmin, hasAnyPermission, hasPermission } from "@/lib/rbac";

// Security response headers applied safely to every SSR page & API response.
// Note: Intentionally omits X-Frame-Options so iframe preview embeds continue working.
export const securityHeadersMiddleware = createMiddleware({ type: "request" }).server(
  async ({ next }) => {
    setResponseHeaders({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
      "X-XSS-Protection": "0",
    });
    return next();
  },
);

// Provides an isolated local/PostgreSQL store adapter in server context.
// Completely independent of any external SaaS database client.
const withStoreContext = (next, request = getRequest()) => {
  const entities = getStoreEntities();
  const storeClient = {
    entities,
    asServiceRole: { entities },
    auth: {
      async me() {
        const user = await getSessionFromRequest(request);
        if (!user) {
          throw Object.assign(new Error("Unauthorized"), { status: 401 });
        }
        return user;
      },
    },
  };

  return next({
    context: {
      request,
      getAuth: () => storeClient,
      getStore: () => storeClient,
    },
  });
};

export const authMiddleware = createMiddleware({ type: "function" }).server(({ next }) =>
  withStoreContext(next),
);

export const authRequestMiddleware = createMiddleware({ type: "request" }).server(
  ({ next, request }) => withStoreContext(next, request),
);

const currentUser = (context) =>
  context
    .getStore()
    .auth.me()
    .catch((error) => {
      if (error?.status === 401 || error?.status === 403) return null;
      throw error;
    });

export const requireUser = createMiddleware({ type: "function" }).server(
  async ({ next, context }) => {
    const user = await currentUser(context);
    if (!user) {
      setResponseStatus(401);
      throw Object.assign(new Error("Unauthorized"), { status: 401, code: "UNAUTHORIZED" });
    }
    return next({ context: { user } });
  },
);

export const requireUserRoute = createMiddleware({ type: "request" }).server(
  async ({ next, context }) => {
    const user = await currentUser(context);
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
    return next({ context: { user } });
  },
);

export const requireAdmin = createMiddleware({ type: "function" }).server(
  async ({ next, context }) => {
    const user = await currentUser(context);
    if (!user) {
      setResponseStatus(401);
      throw Object.assign(new Error("Unauthorized"), { status: 401, code: "UNAUTHORIZED" });
    }
    if (!canAccessAdmin(user)) {
      setResponseStatus(403);
      throw Object.assign(new Error("Forbidden"), { status: 403, code: "FORBIDDEN" });
    }
    return next({ context: { user } });
  },
);

export const requireAdminPanel = requireAdmin;

export function requirePermission(permission) {
  return createMiddleware({ type: "function" }).server(async ({ next, context }) => {
    const user = await currentUser(context);
    if (!user) {
      setResponseStatus(401);
      throw Object.assign(new Error("Unauthorized"), { status: 401, code: "UNAUTHORIZED" });
    }
    if (!hasPermission(user, permission)) {
      setResponseStatus(403);
      throw Object.assign(new Error("Forbidden: missing permission " + permission), {
        status: 403,
        code: "FORBIDDEN",
        permission,
      });
    }
    return next({ context: { user } });
  });
}

export function requireAnyPermission(permissions) {
  return createMiddleware({ type: "function" }).server(async ({ next, context }) => {
    const user = await currentUser(context);
    if (!user) {
      setResponseStatus(401);
      throw Object.assign(new Error("Unauthorized"), { status: 401, code: "UNAUTHORIZED" });
    }
    if (!hasAnyPermission(user, permissions)) {
      setResponseStatus(403);
      throw Object.assign(new Error("Forbidden"), { status: 403, code: "FORBIDDEN" });
    }
    return next({ context: { user } });
  });
}