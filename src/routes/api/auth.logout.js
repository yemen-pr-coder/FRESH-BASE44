import { createFileRoute } from "@tanstack/react-router";
import { buildSessionCookieHeader, isSameOriginIfPresent } from "@/lib/session.server";

export const Route = createFileRoute("/api/auth/logout")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isSameOriginIfPresent(request)) {
          return Response.json(
            { error: "طلب غير مصرح به" },
            { status: 403, headers: { "Cache-Control": "no-store" } },
          );
        }

        const isHttps =
          request.headers.get("x-forwarded-proto") === "https" ||
          new URL(request.url).protocol === "https:";
        return Response.json(
          { ok: true },
          {
            status: 200,
            headers: {
              "Set-Cookie": buildSessionCookieHeader("", { clear: true, secure: isHttps }),
              "Cache-Control": "no-store",
            },
          },
        );
      },
    },
  },
});
