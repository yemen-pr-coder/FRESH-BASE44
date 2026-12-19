// Pure client- and server-safe helper for resolving stored media paths into
// browser-renderable URLs without storing base64 payloads in the database.

const SAFE_STORAGE_FILE_RE = /^(?:[a-z0-9_-]+\/)?[a-f0-9-]{36}\.(webp|avif|png|jpg)$/i;
const BUCKET_NAME_RE = /^[a-z0-9][a-z0-9._-]{0,62}$/i;

function isDirectUrl(value) {
  const s = String(value || "").trim();
  return s.startsWith("http://") || s.startsWith("https://") || s.startsWith("/");
}

function readPublicEnv(key) {
  try {
    if (typeof import.meta !== "undefined" && import.meta.env && import.meta.env[key]) {
      return String(import.meta.env[key]).trim();
    }
  } catch {
    // Ignore when import.meta.env is unavailable
  }
  try {
    if (typeof process !== "undefined" && process.env && process.env[key]) {
      return String(process.env[key]).trim();
    }
  } catch {
    // Ignore in browser runtime without process
  }
  return "";
}

export function getPublicSupabaseStorageConfig() {
  const rawUrl = readPublicEnv("VITE_SUPABASE_URL").replace(/\/+$/, "");
  const bucket = readPublicEnv("VITE_SUPABASE_STORAGE_BUCKET") || "products";

  let validUrl = false;
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      validUrl = parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch {
      validUrl = false;
    }
  }

  return {
    configured: Boolean(validUrl && BUCKET_NAME_RE.test(bucket)),
    url: rawUrl,
    bucket,
  };
}

export function buildPublicSupabaseMediaUrl(storagePath, config = getPublicSupabaseStorageConfig()) {
  if (!config?.configured || !isManagedStoragePath(storagePath)) return "";
  const encodedPath = String(storagePath)
    .trim()
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
  return `${config.url}/storage/v1/object/public/${encodeURIComponent(config.bucket)}/${encodedPath}`;
}

export function isManagedStoragePath(value) {
  const s = String(value || "").trim();
  if (!s || s.includes("..") || s.includes("\\") || s.startsWith("/")) return false;
  return SAFE_STORAGE_FILE_RE.test(s);
}

/**
 * Resolves a stored image value (`{ path, publicUrl }`, `path`, `/api/media/...`,
 * `/assets/...`, or `https://...`) into a URL suitable for `<img>`, `<meta og:image>`,
 * JSON-LD, and XML feeds. Uses `publicUrl` directly (no 302) when provided or
 * when public `VITE_SUPABASE_URL` is configured.
 */
export function resolveMediaUrl(value, options = {}) {
  const explicitPublicUrl =
    (options && typeof options === "object" ? options.publicUrl : "") ||
    (value && typeof value === "object" ? value.publicUrl : "");

  if (isDirectUrl(explicitPublicUrl)) {
    return String(explicitPublicUrl).trim();
  }

  const rawValue =
    value && typeof value === "object" ? value.path || value.url || "" : value;
  const s = String(rawValue || "").trim();
  if (!s) return "";
  if (isDirectUrl(s)) {
    return s;
  }
  if (isManagedStoragePath(s)) {
    const directPublicUrl = buildPublicSupabaseMediaUrl(s);
    if (directPublicUrl) {
      return directPublicUrl;
    }
    const fileName = s.includes("/") ? s.split("/").pop() : s;
    return `/api/media/${fileName}`;
  }
  return s;
}
