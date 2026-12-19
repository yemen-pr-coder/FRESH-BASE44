import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  buildSessionCookieHeader,
  consumeAuthRateLimit,
  createSessionToken,
  extractClientIp,
  isSameOriginIfPresent,
  registerCustomerAccount,
} from "@/lib/session.server";

const RegisterBodySchema = z.object({
  name: z.string().trim().min(2, "الاسم يجب أن لا يقل عن حرفين").max(120).optional(),
  email: z.string().trim().email("البريد الإلكتروني غير صالح").max(255),
  password: z
    .string()
    .min(8, "كلمة المرور يجب أن لا تقل عن 8 أحرف")
    .max(128, "كلمة المرور طويلة جداً"),
});

export const Route = createFileRoute("/api/auth/register")({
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
        const rate = await consumeAuthRateLimit("register", ip, 10, 60_000);
        if (!rate.allowed) {
          return Response.json(
            {
              error: `تم تجاوز الحد المسموح لمحاولات التسجيل. أعد المحاولة بعد ${rate.retryAfterSec} ثانية.`,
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
          return Response.json(
            { error: "طلب غير صالح" },
            { status: 400, headers: { "Cache-Control": "no-store" } },
          );
        }

        const parsed = RegisterBodySchema.safeParse(raw);
        if (!parsed.success) {
          return Response.json(
            { error: parsed.error.issues[0]?.message || "بيانات التسجيل غير صالحة" },
            { status: 400, headers: { "Cache-Control": "no-store" } },
          );
        }

        try {
          const user = await registerCustomerAccount(parsed.data);
          const isHttps =
            request.headers.get("x-forwarded-proto") === "https" ||
            new URL(request.url).protocol === "https:";
          const token = createSessionToken(user);

          return Response.json(
            { user },
            {
              status: 201,
              headers: {
                "Set-Cookie": buildSessionCookieHeader(token, { secure: isHttps }),
                "Cache-Control": "no-store",
              },
            },
          );
        } catch (err) {
          const status = Number(err?.status) || 400;
          return Response.json(
            { error: err?.message || "تعذر إنشاء الحساب", code: err?.code },
            { status, headers: { "Cache-Control": "no-store" } },
          );
        }
      },
    },
  },
});
