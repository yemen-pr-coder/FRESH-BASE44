import { createFileRoute } from "@tanstack/react-router";
import { getImageUrl, isSupabaseStorageConfigured } from "@/lib/supabaseStorage.server";

const SAFE_MEDIA_PARAM_RE = /^[a-f0-9-]{36}\.(webp|avif|png|jpg)$/i;

export const Route = createFileRoute("/api/media/$file")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        if (!isSupabaseStorageConfigured()) {
          return Response.json(
            {
              error:
                "تخزين الصور (Supabase Storage) غير مهيأ — يرجى ضبط SUPABASE_URL وSUPABASE_SERVICE_ROLE_KEY وSUPABASE_STORAGE_BUCKET.",
              code: "STORAGE_NOT_CONFIGURED",
            },
            { status: 503 },
          );
        }

        const rawFile = String(params.file || "").trim();
        if (!SAFE_MEDIA_PARAM_RE.test(rawFile)) {
          return new Response("Not Found", { status: 404 });
        }

        try {
          const publicUrl = getImageUrl(rawFile);
          return new Response(null, {
            status: 302,
            headers: {
              Location: publicUrl,
              "Cache-Control": "public, max-age=86400, s-maxage=31536000, stale-while-revalidate=604800",
              "X-Content-Type-Options": "nosniff",
            },
          });
        } catch (err) {
          return Response.json(
            { error: err?.message || "تعذر بناء رابط الصورة من Supabase Storage" },
            { status: err?.status || 503 },
          );
        }
      },
    },
  },
});
