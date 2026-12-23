import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  authenticateUserCredentials,
  buildSessionCookieHeader,
  consumeAuthRateLimit,
  createSessionToken,
  extractClientIp,
  isSameOriginIfPresent,
} from "@/lib/session.server";

const LoginBodySchema = z.object({
  email: z.string().email("البريد الإلكتروني غير صالح").max(255),
  password: z.string().min(1, "كلمة المرور مطلوبة").max(256),
});

export const Route = createFileRoute("/api/auth/login")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isSameOriginIfPresent(request)) {
          return Response.json(
            { error: "طلب غير مصرح به" },
            { status: 403, headers: { "Cache-Control": "no-store" } },
          );
        }

        const ip = extractClientIp(request);
        const rate = await consumeAuthRateLimit("login", ip, 15, 60_000);
        if (!rate.allowed) {
          return Response.json(
            {
              error: `تم تجاوز الحد المسموح لمحاولات الدخول. أعد المحاولة بعد ${rate.retryAfterSec} ثانية.`,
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

        let raw;
        try {
          raw = await request.json();
        } catch {
          return Response.json({ error: "طلب غير صالح" }, { status: 400 });
        }

        const parsed = LoginBodySchema.safeParse(raw);
        if (!parsed.success) {
          return Response.json(
            { error: parsed.error.issues[0]?.message || "بيانات الدخول غير صالحة" },
            { status: 400 },
          );
        }

        try {
          const user = await authenticateUserCredentials(
            parsed.data.email,
            parsed.data.password,
          );
          if (!user) {
            return Response.json(
              { error: "البريد الإلكتروني أو كلمة المرور غير صحيحة" },
              { status: 401, headers: { "Cache-Control": "no-store" } },
            );
          }

          const isHttps =
            request.headers.get("x-forwarded-proto") === "https" ||
            new URL(request.url).protocol === "https:";
          const token = createSessionToken(user);

          return Response.json(
            { user },
            {
              status: 200,
              headers: {
                "Set-Cookie": buildSessionCookieHeader(token, { secure: isHttps }),
                "Cache-Control": "no-store",
              },
            },
          );
        } catch (err) {
          const rawMsg = String(err?.message || "");
          const isSessionSecretErr = rawMsg.includes("SESSION_SECRET");
          console.error("[FRESH] /api/auth/login error:", rawMsg.slice(0, 200));
          return Response.json(
            {
              error: isSessionSecretErr
                ? "إعداد SESSION_SECRET على الخادم غير مكتمل (مطلوب 32+ حرفاً في الإنتاج)"
                : "تعذر إتمام تسجيل الدخول حالياً بسبب خطأ في الخادم أو قاعدة البيانات",
              code: isSessionSecretErr ? "SESSION_SECRET_INVALID" : "AUTH_SERVER_ERROR",
            },
            { status: 500, headers: { "Cache-Control": "no-store" } },
          );
        }
      },
    },
  },
});
