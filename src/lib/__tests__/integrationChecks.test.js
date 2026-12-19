import { afterEach, describe, expect, it } from "vitest";
import { localEntities } from "@/lib/localStore";
import { canAccessAdmin, hasAnyPermission, PERMISSIONS } from "@/lib/rbac";
import {
  createSessionToken,
  invalidateUserSessionCache,
  registerCustomerAccount,
  resetUserSessionCacheForTests,
} from "@/lib/session.server";
import { Route as UploadImageRoute } from "@/routes/api/admin.upload-image";
import { Route as MeRoute } from "@/routes/api/auth.me";

const TINY_PNG = new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0,
  0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 10, 73, 68, 65, 84, 120,
  156, 99, 0, 1, 0, 0, 5, 0, 1, 13, 10, 45, 180, 0, 0, 0, 0, 73, 69, 78, 68,
  174, 66, 96, 130,
]);

const ORIG_ENV = {
  DATABASE_URL: process.env.DATABASE_URL,
  SUPABASE_URL: process.env.SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
};

function makeUploadRequest({ withXhr = true } = {}) {
  const fd = new FormData();
  fd.append("file", new Blob([TINY_PNG], { type: "image/png" }), "probe.png");
  const headers = new Headers();
  if (withXhr) headers.set("X-Requested-With", "XMLHttpRequest");
  return new Request("http://127.0.0.1:3000/api/admin/upload-image", {
    method: "POST",
    headers,
    body: fd,
  });
}

afterEach(() => {
  resetUserSessionCacheForTests();
  for (const [k, v] of Object.entries(ORIG_ENV)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe("Integration Checks: RBAC Upload, Viewer Access, and Local Session Deactivation", () => {
  it("allows admin upload attempt (503 when storage unconfigured), blocks viewer (403) and missing CSRF header (403)", async () => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const postHandler = UploadImageRoute.options.server.handlers.POST;

    const adminRes = await postHandler({
      request: makeUploadRequest({ withXhr: true }),
      context: { user: { id: "u-admin", email: "admin@fresh.sa", role: "admin" } },
    });
    expect(adminRes.status).toBe(503);

    const noCsrfRes = await postHandler({
      request: makeUploadRequest({ withXhr: false }),
      context: { user: { id: "u-admin", email: "admin@fresh.sa", role: "admin" } },
    });
    expect(noCsrfRes.status).toBe(403);

    const viewerRes = await postHandler({
      request: makeUploadRequest({ withXhr: true }),
      context: { user: { id: "u-viewer", email: "viewer@fresh.sa", role: "viewer" } },
    });
    expect(viewerRes.status).toBe(403);

    expect(canAccessAdmin({ role: "viewer" })).toBe(true);
    expect(
      hasAnyPermission({ role: "viewer" }, [PERMISSIONS.PRODUCTS_CREATE, PERMISSIONS.PRODUCTS_EDIT]),
    ).toBe(false);
  });

  it("invalidates /api/auth/me (401) in localStore mode after user deactivation (isActive = false)", async () => {
    delete process.env.DATABASE_URL;
    const email = `deactivate-${Date.now()}@fresh.sa`;
    const created = await registerCustomerAccount({
      name: "Deactivate Check",
      email,
      password: "SafePassword123!",
    });
    await localEntities.User.update(created.id, { role: "viewer" });
    invalidateUserSessionCache(created.id);

    const token = createSessionToken({ ...created, role: "viewer" });
    const meHandler = MeRoute.options.server.handlers.GET;
    const makeMeReq = () =>
      new Request("http://127.0.0.1:3000/api/auth/me", {
        headers: { Cookie: `fresh_session=${encodeURIComponent(token)}` },
      });

    const beforeRes = await meHandler({ request: makeMeReq() });
    expect(beforeRes.status).toBe(200);
    const beforeBody = await beforeRes.json();
    expect(beforeBody.user).toMatchObject({ id: created.id, role: "viewer" });

    await localEntities.User.update(created.id, { isActive: false });
    invalidateUserSessionCache(created.id);

    const afterRes = await meHandler({ request: makeMeReq() });
    expect(afterRes.status).toBe(401);
  });
});
