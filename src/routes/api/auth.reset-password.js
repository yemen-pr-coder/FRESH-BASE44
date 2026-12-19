import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  consumeAuthRateLimit,
  extractClientIp,
  isSameOriginIfPresent,
} from "@/lib/session.server";
import { completePasswordReset } from "@/lib/passwordReset.server";

const ResetPasswordSchema = z.object({
  token: z.string().trim().min(16, "رمز الاستعادة غير صالح").max(256),
  newPassword: z
    .string()
    .min(8, "كلمة المرور يجب أن تتكون من 8 أحرف على الأقل")
    .max(128, "كلمة المرور طويلة جداً"),
});

export const Route = createFileRoute("/api/auth/reset-password")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isSameOriginIfPresent(request)) {
          return Response.json(
            { ok: false, error: "طلب غير مصرح به", message: "طلب غير مصرح به" },
            { status: 403, headers: { "Cache-Control": "no-store" } },
          );
        }

        const ip = extractClientIp(request);
        const rate = await consumeAuthRateLimit("reset_password", ip, 10, 60_000);
        if (!rate.allowed) {
          const msg = `تم تجاوز الحد المسموح لمحاولات إعادة التعيين. أعد المحاولة بعد ${rate.retryAfterSec} ثانية.`;
          return Response.json(
            { ok: false, error: msg, message: msg, code: "RATE_LIMITED" },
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
            { ok: false, error: "طلب غير صالح", message: "طلب غير صالح" },
            { status: 400, headers: { "Cache-Control": "no-store" } },
          );
        }

        const parsed = ResetPasswordSchema.safeParse(raw);
        if (!parsed.success) {
          const msg = parsed.error.issues[0]?.message || "بيانات إعادة التعيين غير صالحة";
          return Response.json(
            { ok: false, error: msg, message: msg },
            { status: 400, headers: { "Cache-Control": "no-store" } },
          );
        }

        try {
          const result = await completePasswordReset({
            token: parsed.data.token,
            newPassword: parsed.data.newPassword,
          });
          return Response.json(result, {
            status: 200,
            headers: { "Cache-Control": "no-store" },
          });
        } catch (err) {
          const status = err?.status || 500;
          const msg = err?.message || "تعذر تحديث كلمة المرور";
          return Response.json(
            {
              ok: false,
              error: msg,
              message: msg,
              ...(err?.code ? { code: err.code } : {}),
            },
            { status, headers: { "Cache-Control": "no-store" } },
          );
        }
      },
    },
  },
});
