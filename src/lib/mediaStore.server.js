import {
  deleteImage,
  detectImageSignature,
  extractSupabasePathFromUrl,
  isSupabaseStorageConfigured,
  uploadImage,
} from "@/lib/supabaseStorage.server";

export { detectImageSignature };

export async function saveUploadedProductImage(bytes, fileName = "", contentType = "") {
  const uploaded = await uploadImage(bytes, fileName, contentType);
  return {
    path: uploaded.path,
    publicUrl: uploaded.publicUrl,
    fileName: uploaded.path,
    key: uploaded.path,
    storage: "supabase-storage",
    url: uploaded.publicUrl,
    contentType: uploaded.contentType,
    size: uploaded.size,
  };
}

/**
 * Best-effort orphan image cleanup in Supabase Storage.
 * Never throws so database operations stay atomic and unaffected by storage latency.
 */
export async function deleteMediaByUrls(urls = []) {
  if (!isSupabaseStorageConfigured()) return;

  const uniqueUrls = Array.from(
    new Set(urls.filter((u) => typeof u === "string" && u.trim())),
  );
  for (const url of uniqueUrls) {
    const storagePath = extractSupabasePathFromUrl(url);
    if (!storagePath) continue;

    try {
      await deleteImage(storagePath);
    } catch (err) {
      console.warn("Supabase Storage orphan media cleanup failed:", err?.message || storagePath);
    }
  }
}
