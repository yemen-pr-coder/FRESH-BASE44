import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  consumeAuthRateLimit,
  extractClientIp,
  isSameOriginIfPresent,
} from "@/lib/session.server";
import { requestPasswordReset } from "@/lib/passwordReset.server";

const ForgotPasswordSchema = z.object({
  email: z.string().trim().email("البريد الإلكتروني غير صالح").max(255),
});

export const Route = createFileRoute("/api/auth/forgot-password")({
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
        const rate = await consumeAuthRateLimit("forgot_password", ip, 5, 60_000);
        if (!rate.allowed) {
          const msg = `تم تجاوز الحد المسموح لطلبات استعادة كلمة المرور. أعد المحاولة بعد ${rate.retryAfterSec} ثانية.`;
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

        const parsed = ForgotPasswordSchema.safeParse(raw);
        if (!parsed.success) {
          const msg = parsed.error.issues[0]?.message || "البريد الإلكتروني غير صالح";
          return Response.json(
            { ok: false, error: msg, message: msg },
            { status: 400, headers: { "Cache-Control": "no-store" } },
          );
        }

        let origin = "";
        try {
          origin = new URL(request.url).origin;
        } catch {
          origin = "";
        }

        try {
          const result = await requestPasswordReset({
            email: parsed.data.email,
            origin,
          });
          return Response.json(
            {
              ok: result.ok,
              message: result.message,
              ...(result.code ? { code: result.code } : {}),
            },
            { status: result.status || 200, headers: { "Cache-Control": "no-store" } },
          );
        } catch (err) {
          const status = err?.status || 500;
          const msg = err?.message || "تعذر إرسال رابط استعادة كلمة المرور حالياً";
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
