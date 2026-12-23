import { createFileRoute } from "@tanstack/react-router";
import { requireUserRoute } from "@/lib/auth-middleware";
import { saveUploadedProductImage } from "@/lib/mediaStore.server";
import { hasAnyPermission, PERMISSIONS } from "@/lib/rbac";

function isTrustedSameOrigin(request) {
  if (request.headers.get("x-requested-with") === "XMLHttpRequest") return true;
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export const Route = createFileRoute("/api/admin/upload-image")({
  server: {
    middleware: [requireUserRoute],
    handlers: {
      POST: async ({ request, context }) => {
        if (
          !hasAnyPermission(context.user, [
            PERMISSIONS.PRODUCTS_CREATE,
            PERMISSIONS.PRODUCTS_EDIT,
            PERMISSIONS.SETTINGS_EDIT,
          ])
        ) {
          return Response.json(
            { error: "ليست لديك صلاحية رفع الصور" },
            { status: 403 },
          );
        }

        if (!isTrustedSameOrigin(request)) {
          return Response.json({ error: "طلب غير موثوق المصدر" }, { status: 403 });
        }

        const contentType = request.headers.get("content-type") || "";
        if (!contentType.includes("multipart/form-data")) {
          return Response.json(
            { error: "يجب إرسال الصورة بصيغة multipart/form-data" },
            { status: 400 },
          );
        }

        let formData;
        try {
          formData = await request.formData();
        } catch {
          return Response.json({ error: "تعذر قراءة بيانات الملف" }, { status: 400 });
        }

        const file = formData.get("file");
        if (!file || typeof file.arrayBuffer !== "function") {
          return Response.json({ error: "حقل الملف (file) مطلوب" }, { status: 400 });
        }

        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          const saved = await saveUploadedProductImage(bytes, file.name || "", file.type || "");
          return Response.json(
            {
              path: saved.path,
              publicUrl: saved.publicUrl,
              url: saved.publicUrl,
              contentType: saved.contentType,
              size: saved.size,
              storage: saved.storage,
            },
            { status: 201 },
          );
        } catch (err) {
          return Response.json(
            { error: err?.message || "فشل رفع الصورة إلى التخزين" },
            { status: err?.status || 400 },
          );
        }
      },
    },
  },
});
