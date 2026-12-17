import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  authenticateUserCredentials,
  buildSessionCookieHeader,
  createSessionToken,
} from "@/lib/session.server";

const LoginBodySchema = z.object({
  email: z.string().email("البريد الإلكتروني غير صالح").max(255),
  password: z.string().min(1, "كلمة المرور مطلوبة").max(256),
});

export const Route = createFileRoute("/api/auth/login")({
  server: {
    handlers: {
      POST: async ({ request }) => {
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

        const user = await authenticateUserCredentials(
          parsed.data.email,
          parsed.data.password,
        );
        if (!user) {
          return Response.json(
            { error: "البريد الإلكتروني أو كلمة المرور غير صحيحة" },
            { status: 401 },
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
      },
    },
  },
});
