import { randomUUID } from "node:crypto";

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB
const BUCKET_NAME_RE = /^[a-z0-9][a-z0-9._-]{0,62}$/i;
const SAFE_OBJECT_PATH_RE = /^(?:[a-z0-9_-]+\/)?[a-zA-Z0-9][a-zA-Z0-9._-]*$/;

const ALLOWED_IMAGE_MIMES = new Set([
  "image/webp",
  "image/avif",
  "image/png",
  "image/jpeg",
  "image/jpg",
]);

/**
 * Detects real image type from file magic bytes (WebP, AVIF, PNG, JPEG).
 * Returns null for SVG, HTML, scripts, or unrecognized payloads.
 */
export function detectImageSignature(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 12) return null;

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ext: "webp", contentType: "image/webp" };
  }

  // AVIF / ISOBMFF ftypavif / ftypavis / ftypmif1
  if (
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (brand === "avif" || brand === "avis" || brand === "mif1") {
      return { ext: "avif", contentType: "image/avif" };
    }
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { ext: "png", contentType: "image/png" };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: "jpg", contentType: "image/jpeg" };
  }

  return null;
}

export function getSupabaseStorageConfig() {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "") || "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";
  const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || "";

  let validUrl = false;
  if (url) {
    try {
      const parsed = new URL(url);
      validUrl = parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch {
      validUrl = false;
    }
  }

  const validBucket = Boolean(bucket) && BUCKET_NAME_RE.test(bucket);
  const configured = Boolean(validUrl && serviceRoleKey && validBucket);

  return {
    configured,
    url,
    serviceRoleKey,
    bucket,
    validUrl,
    validBucket,
  };
}

export function isSupabaseStorageConfigured() {
  return getSupabaseStorageConfig().configured;
}

export function getSupabaseStorageStatus() {
  const cfg = getSupabaseStorageConfig();
  return {
    provider: cfg.configured ? "supabase-storage" : "not_configured",
    configured: cfg.configured,
    urlConfigured: Boolean(cfg.url && cfg.validUrl),
    credentialsConfigured: Boolean(cfg.serviceRoleKey),
    bucketConfigured: Boolean(cfg.bucket && cfg.validBucket),
    bucket: cfg.bucket || null,
  };
}

/**
 * Validates and normalizes a Supabase Storage object path, blocking any path traversal.
 */
export function assertSafeStoragePath(inputPath) {
  const raw = String(inputPath || "").trim();
  if (
    !raw ||
    raw.length > 255 ||
    raw.includes("\0") ||
    raw.includes("\\") ||
    raw.includes("..") ||
    raw.includes("?") ||
    raw.includes("#") ||
    raw.startsWith("/") ||
    raw.endsWith("/") ||
    raw.includes("//") ||
    !SAFE_OBJECT_PATH_RE.test(raw)
  ) {
    throw Object.assign(new Error("مسار الصورة غير صالح"), { status: 400 });
  }
  return raw;
}

function encodeStorageObjectPath(objectPath) {
  return objectPath
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

/**
 * Extracts a safe Supabase Storage object path from a stored DB `path`,
 * `/api/media/<file>`, or a Supabase public object URL matching the configured bucket.
 */
export function extractSupabasePathFromUrl(value) {
  const raw = String(value || "").trim();
  if (!raw || raw.includes("..") || raw.includes("\\")) return null;

  if (raw.startsWith("/api/media/")) {
    const filePart = raw.slice("/api/media/".length).split("?")[0];
    try {
      return assertSafeStoragePath(filePart);
    } catch {
      return null;
    }
  }

  if (!raw.includes("://") && !raw.startsWith("/")) {
    try {
      return assertSafeStoragePath(raw);
    } catch {
      return null;
    }
  }

  const cfg = getSupabaseStorageConfig();
  if (cfg.url && cfg.bucket) {
    const publicPrefix = `${cfg.url}/storage/v1/object/public/${encodeURIComponent(cfg.bucket)}/`;
    if (raw.startsWith(publicPrefix)) {
      const objectPart = raw.slice(publicPrefix.length).split("?")[0];
      try {
        return assertSafeStoragePath(decodeURIComponent(objectPart));
      } catch {
        return null;
      }
    }
  }

  return null;
}

function requireConfiguredStorage() {
  const cfg = getSupabaseStorageConfig();
  if (!cfg.configured) {
    throw Object.assign(
      new Error("تخزين الصور (Supabase Storage) غير مهيأ على الخادم"),
      { status: 503, code: "STORAGE_NOT_CONFIGURED" },
    );
  }
  return cfg;
}

/**
 * Returns the public CDN/object URL for a stored Supabase Storage object path.
 */
export function getImageUrl(path) {
  const cfg = requireConfiguredStorage();
  const cleanPath = assertSafeStoragePath(path);
  return `${cfg.url}/storage/v1/object/public/${encodeURIComponent(cfg.bucket)}/${encodeStorageObjectPath(cleanPath)}`;
}

/**
 * Validates Magic Bytes + max 2MB size and uploads an image to Supabase Storage.
 * Generates a collision-free UUID + extension filename (ignoring caller directory traversal).
 */
export async function uploadImage(buffer, filename = "", contentType = "") {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer || 0);
  if (bytes.length === 0) {
    throw Object.assign(new Error("ملف الصورة فارغ"), { status: 400 });
  }
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw Object.assign(new Error("حجم الصورة يتجاوز الحد الأقصى (2 ميجابايت)"), { status: 413 });
  }

  if (contentType) {
    const normalizedMime = String(contentType).split(";")[0].trim().toLowerCase();
    if (!ALLOWED_IMAGE_MIMES.has(normalizedMime)) {
      throw Object.assign(
        new Error("نوع الملف غير مدعوم. يُسمح فقط بـ WebP أو AVIF أو PNG أو JPEG."),
        { status: 400 },
      );
    }
  }

  const sig = detectImageSignature(bytes);
  if (!sig) {
    throw Object.assign(
      new Error("صيغة الصورة غير مدعومة. يُسمح فقط بـ WebP أو AVIF أو PNG أو JPEG."),
      { status: 400 },
    );
  }

  const cfg = requireConfiguredStorage();

  // Always derive a UUID + extension filename so caller input can never cause path traversal.
  void filename;
  const safePath = `${randomUUID()}.${sig.ext}`;
  const uploadEndpoint = `${cfg.url}/storage/v1/object/${encodeURIComponent(cfg.bucket)}/${encodeStorageObjectPath(safePath)}`;

  const res = await fetch(uploadEndpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.serviceRoleKey}`,
      apikey: cfg.serviceRoleKey,
      "Content-Type": sig.contentType,
      "x-upsert": "false",
      "cache-control": "31536000",
    },
    body: bytes,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw Object.assign(
      new Error(
        `فشل رفع الصورة إلى Supabase Storage (HTTP ${res.status})${errText ? `: ${errText.slice(0, 120)}` : ""}`,
      ),
      { status: 502 },
    );
  }

  return {
    path: safePath,
    publicUrl: getImageUrl(safePath),
    contentType: sig.contentType,
    size: bytes.length,
  };
}

/**
 * Deletes an object from Supabase Storage by its stored `path` (or `/api/media/...` / public URL).
 */
export async function deleteImage(path) {
  const cleanPath = assertSafeStoragePath(path);
  const cfg = getSupabaseStorageConfig();
  if (!cfg.configured) {
    return { deleted: false, skipped: true, path: cleanPath };
  }

  const deleteEndpoint = `${cfg.url}/storage/v1/object/${encodeURIComponent(cfg.bucket)}/${encodeStorageObjectPath(cleanPath)}`;
  const res = await fetch(deleteEndpoint, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${cfg.serviceRoleKey}`,
      apikey: cfg.serviceRoleKey,
    },
  });

  if (res.ok || res.status === 404) {
    return { deleted: true, status: res.status, path: cleanPath };
  }
  return { deleted: false, status: res.status, path: cleanPath };
}

/**
 * Health check for Supabase Storage bucket accessibility (`ok` | `error` | `not_configured`).
 */
export async function checkSupabaseStorageHealth() {
  const summary = getSupabaseStorageStatus();
  if (!summary.configured) {
    return {
      status: "not_configured",
      ...summary,
      message:
        "متغيرات Supabase Storage غير مضبوطة (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / SUPABASE_STORAGE_BUCKET).",
    };
  }

  const cfg = getSupabaseStorageConfig();
  const bucketEndpoint = `${cfg.url}/storage/v1/bucket/${encodeURIComponent(cfg.bucket)}`;
  const startedAt = Date.now();
  try {
    let res = await fetch(bucketEndpoint, {
      method: "HEAD",
      headers: {
        Authorization: `Bearer ${cfg.serviceRoleKey}`,
        apikey: cfg.serviceRoleKey,
      },
    });
    if (res.status === 405) {
      res = await fetch(bucketEndpoint, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${cfg.serviceRoleKey}`,
          apikey: cfg.serviceRoleKey,
        },
      });
    }
    const latencyMs = Date.now() - startedAt;
    if (res.ok) {
      return {
        status: "ok",
        ...summary,
        latencyMs,
        message: `متصل بحاوية Supabase Storage (${cfg.bucket}) بنجاح.`,
      };
    }
    return {
      status: "error",
      ...summary,
      latencyMs,
      error: `HTTP ${res.status}`,
      message: `فشل التحقق من حاوية Supabase Storage (HTTP ${res.status}).`,
    };
  } catch (err) {
    return {
      status: "error",
      ...summary,
      latencyMs: Date.now() - startedAt,
      error: err?.message || "Connection failed",
      message: "تعذر الاتصال بـ Supabase Storage.",
    };
  }
}
