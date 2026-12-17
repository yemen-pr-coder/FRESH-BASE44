import { createFileRoute } from "@tanstack/react-router";
import { buildSessionCookieHeader } from "@/lib/session.server";

export const Route = createFileRoute("/api/auth/logout")({
  server: {
    handlers: {
      POST: async ({ request }) => {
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
