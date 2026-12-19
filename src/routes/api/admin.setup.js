import { createFileRoute } from "@tanstack/react-router";
import {
  buildCsrfCookieHeader,
  consumeSetupRateLimit,
  extractSetupClientIp,
  isSameOriginOrXhr,
  isSecureRequest,
  issueSetupCsrfToken,
  logSetupAttempt,
  SETUP_CSRF_COOKIE,
  SetupBodySchema,
  verifySetupCsrfPair,
} from "@/lib/adminSetup.server";
import {
  buildSessionCookieHeader,
  claimFirstAdmin,
  createSessionToken,
  getAdminSetupStatus,
  parseCookieHeader,
} from "@/lib/session.server";

export const Route = createFileRoute("/api/admin/setup")({
  server: {
    handlers: {
      GET: async (ctx) => {
        const status = await getAdminSetupStatus();
        const csrfToken = issueSetupCsrfToken();
        const secure = isSecureRequest(ctx?.request);
        return Response.json(
          { ...status, csrfToken },
          {
            status: 200,
            headers: {
              "Cache-Control": "no-store",
              "Set-Cookie": buildCsrfCookieHeader(csrfToken, { secure }),
            },
          },
        );
      },
      POST: async ({ request }) => {
        const ip = extractSetupClientIp(request);
        const rate = await consumeSetupRateLimit(ip);
        if (!rate.allowed) {
          logSetupAttempt({
            outcome: "rate_limited",
            status: 429,
            reason: "RATE_LIMIT_EXCEEDED",
            ip,
            email: null,
          });
          return Response.json(
            {
              error: `تم تجاوز الحد المسموح (5 محاولات في الدقيقة). أعد المحاولة بعد ${rate.retryAfterSec} ثانية.`,
              code: "RATE_LIMITED",
            },
            {
              status: 429,
              headers: {
                "Retry-After": String(rate.retryAfterSec),
                "Cache-Control": "no-store",
              },
            },
          );
        }

        if (!isSameOriginOrXhr(request)) {
          logSetupAttempt({
            outcome: "failure",
            status: 403,
            reason: "UNTRUSTED_ORIGIN",
            ip,
            email: null,
          });
          return Response.json(
            { error: "طلب غير مصرح به" },
            { status: 403, headers: { "Cache-Control": "no-store" } },
          );
        }

        let raw;
        try {
          raw = await request.json();
        } catch {
          logSetupAttempt({
            outcome: "failure",
            status: 400,
            reason: "INVALID_JSON",
            ip,
            email: null,
          });
          return Response.json(
            { error: "بيانات JSON غير صالحة" },
            { status: 400, headers: { "Cache-Control": "no-store" } },
          );
        }

        const headerCsrf = request.headers.get("x-csrf-token") || raw?.csrfToken;
        const cookieCsrf = parseCookieHeader(request.headers.get("cookie"), SETUP_CSRF_COOKIE);
        if (!verifySetupCsrfPair({ headerOrBodyToken: headerCsrf, cookieToken: cookieCsrf })) {
          logSetupAttempt({
            outcome: "failure",
            status: 403,
            reason: "INVALID_CSRF",
            ip,
            email: raw?.email,
          });
          return Response.json(
            {
              error: "رمز التحقق الأمني (CSRF) مفقود أو غير صالح. حدّث الصفحة وأعد المحاولة.",
              code: "INVALID_CSRF",
            },
            { status: 403, headers: { "Cache-Control": "no-store" } },
          );
        }

        const parsed = SetupBodySchema.safeParse(raw);
        if (!parsed.success) {
          logSetupAttempt({
            outcome: "failure",
            status: 400,
            reason: "VALIDATION_ERROR",
            ip,
            email: raw?.email,
          });
          return Response.json(
            { error: parsed.error.issues[0]?.message || "البيانات غير صالحة" },
            { status: 400, headers: { "Cache-Control": "no-store" } },
          );
        }

        try {
          const user = await claimFirstAdmin({
            email: parsed.data.email,
            password: parsed.data.password,
          });
          const isHttps = isSecureRequest(request);
          const token = createSessionToken(user);

          logSetupAttempt({
            outcome: "success",
            status: 201,
            reason: "ADMIN_CREATED",
            ip,
            email: user.email,
          });

          const headers = new Headers({ "Cache-Control": "no-store" });
          headers.append("Set-Cookie", buildSessionCookieHeader(token, { secure: isHttps }));
          headers.append("Set-Cookie", buildCsrfCookieHeader("", { secure: isHttps, clear: true }));

          return Response.json({ ok: true, user }, { status: 201, headers });
        } catch (err) {
          const status = Number(err?.status) || 403;
          logSetupAttempt({
            outcome: "failure",
            status,
            reason: err?.code || "CLAIM_FAILED",
            ip,
            email: parsed.data.email,
          });
          return Response.json(
            { error: err?.message || "تعذر إنشاء حساب المدير", code: err?.code },
            { status, headers: { "Cache-Control": "no-store" } },
          );
        }
      },
    },
  },
});
