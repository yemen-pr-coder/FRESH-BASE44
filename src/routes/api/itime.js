import { createFileRoute } from "@tanstack/react-router";

// Server time endpoint. Handlers receive `context.getAuth()` and `context.getStore()`
// from authRequestMiddleware.
export const Route = createFileRoute("/api/itime")({
  server: {
    handlers: {
      GET: async () =>
        Response.json({ now: new Date().toISOString() }, { headers: { "cache-control": "no-store" } }),
    },
  },
});
