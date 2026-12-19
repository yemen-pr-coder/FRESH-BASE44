import { createFileRoute } from "@tanstack/react-router";
import { getSessionFromRequest } from "@/lib/session.server";

export const Route = createFileRoute("/api/auth/me")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const user = await getSessionFromRequest(request);
        if (!user) {
          return Response.json(
            { user: null },
            { status: 401, headers: { "Cache-Control": "no-store" } },
          );
        }
        return Response.json(
          { user },
          { status: 200, headers: { "Cache-Control": "no-store" } },
        );
      },
    },
  },
});
