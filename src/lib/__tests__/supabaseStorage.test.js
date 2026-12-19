import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MAX_IMAGE_BYTES,
  checkSupabaseStorageHealth,
  deleteImage,
  getImageUrl,
  uploadImage,
} from "@/lib/supabaseStorage.server";
import { resolveMediaUrl } from "@/lib/mediaUrl";

const LIVE_CONFIGURED = Boolean(
  process.env.SUPABASE_URL?.trim() &&
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() &&
    process.env.SUPABASE_STORAGE_BUCKET?.trim(),
);

const VALID_WEBP = Uint8Array.from([
  0x52, 0x49, 0x46, 0x46, 0x1a, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
  0x56, 0x50, 0x38, 0x20, 0x0e, 0x00, 0x00, 0x00, 0x30, 0x01, 0x00, 0x9d,
  0x01, 0x2a, 0x01, 0x00, 0x01, 0x00, 0x02, 0x00, 0x34, 0x25, 0xa4, 0x00,
  0x03, 0x70, 0x00, 0xfe, 0xfb, 0x94, 0x00, 0x00,
]);

describe("Supabase Storage integration & security validation", () => {
  const savedEnv = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    SUPABASE_STORAGE_BUCKET: process.env.SUPABASE_STORAGE_BUCKET,
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
    VITE_SUPABASE_STORAGE_BUCKET: process.env.VITE_SUPABASE_STORAGE_BUCKET,
  };

  afterEach(() => {
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    vi.restoreAllMocks();
  });

  it.skipIf(!LIVE_CONFIGURED)(
    "uploads a real test image, reads its publicUrl, and deletes it from Supabase Storage",
    async () => {
      const uploaded = await uploadImage(VALID_WEBP, "integration-test.webp", "image/webp");
      expect(uploaded.path).toMatch(/^[a-f0-9-]+\.webp$/);
      expect(uploaded.publicUrl).toBe(getImageUrl(uploaded.path));

      try {
        const readRes = await fetch(uploaded.publicUrl);
        expect(readRes.ok).toBe(true);
        const downloaded = new Uint8Array(await readRes.arrayBuffer());
        expect(downloaded.byteLength).toBe(VALID_WEBP.byteLength);
      } finally {
        const deleted = await deleteImage(uploaded.path);
        expect(deleted.deleted).toBe(true);
      }
    },
  );

  it("rejects invalid magic bytes (e.g., SVG/HTML/text) before calling Supabase", async () => {
    process.env.SUPABASE_URL = "https://itmaktnwjgrqekokcjjt.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
    process.env.SUPABASE_STORAGE_BUCKET = "products";

    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const fakeSvg = new TextEncoder().encode("<svg><script>alert(1)</script></svg>");

    await expect(uploadImage(fakeSvg, "evil.webp", "image/webp")).rejects.toMatchObject({
      status: 400,
    });
    await expect(uploadImage(VALID_WEBP, "evil.svg", "image/svg+xml")).rejects.toMatchObject({
      status: 400,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects files larger than 2MB before calling Supabase", async () => {
    process.env.SUPABASE_URL = "https://itmaktnwjgrqekokcjjt.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
    process.env.SUPABASE_STORAGE_BUCKET = "products";

    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const oversized = new Uint8Array(MAX_IMAGE_BYTES + 1);
    oversized.set(VALID_WEBP, 0);

    await expect(uploadImage(oversized, "huge.webp", "image/webp")).rejects.toMatchObject({
      status: 413,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("sanitizes uploaded filenames to UUID + extension and blocks path traversal on get/delete", async () => {
    process.env.SUPABASE_URL = "https://itmaktnwjgrqekokcjjt.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
    process.env.SUPABASE_STORAGE_BUCKET = "products";

    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));

    const uploaded = await uploadImage(VALID_WEBP, "../../etc/passwd.webp", "image/webp");
    expect(uploaded.path).toMatch(/^[a-f0-9-]+\.webp$/);
    expect(uploaded.path).not.toContain("..");
    expect(resolveMediaUrl(uploaded.path)).toBe(`/api/media/${uploaded.path}`);

    expect(() => getImageUrl("../secrets.webp")).toThrow();
    await expect(deleteImage("../../evil.webp")).rejects.toMatchObject({ status: 400 });
  });

  it("reports not_configured, ok, and error states accurately in checkSupabaseStorageHealth", async () => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_STORAGE_BUCKET;

    const unconfigured = await checkSupabaseStorageHealth();
    expect(unconfigured.status).toBe("not_configured");

    process.env.SUPABASE_URL = "https://itmaktnwjgrqekokcjjt.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
    process.env.SUPABASE_STORAGE_BUCKET = "products";

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(null, { status: 200 }));
    const healthy = await checkSupabaseStorageHealth();
    expect(healthy.status).toBe("ok");

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(null, { status: 404 }));
    const failed = await checkSupabaseStorageHealth();
    expect(failed.status).toBe("error");
  });

  it("returns 503 on /api/media/$file when unconfigured and redirects 302 to publicUrl when configured", async () => {
    const { Route: MediaRoute } = await import("@/routes/api/media.$file");
    const mediaGet = MediaRoute.options.server.handlers.GET;
    const sampleFile = "123e4567-e89b-42d3-a456-426614174000.webp";

    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_STORAGE_BUCKET;

    const unconfiguredRes = await mediaGet({ params: { file: sampleFile } });
    expect(unconfiguredRes.status).toBe(503);

    process.env.SUPABASE_URL = "https://itmaktnwjgrqekokcjjt.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
    process.env.SUPABASE_STORAGE_BUCKET = "products";

    const redirectRes = await mediaGet({ params: { file: sampleFile } });
    expect(redirectRes.status).toBe(302);
    expect(redirectRes.headers.get("location")).toBe(
      `https://itmaktnwjgrqekokcjjt.supabase.co/storage/v1/object/public/products/${sampleFile}`,
    );
  });

  it("P2 #3: resolves direct Supabase publicUrl without /api/media 302 when publicUrl or VITE_SUPABASE_URL is available", () => {
    const sampleFile = "123e4567-e89b-42d3-a456-426614174000.webp";
    const expectedDirect = `https://itmaktnwjgrqekokcjjt.supabase.co/storage/v1/object/public/products/${sampleFile}`;

    // Without VITE_SUPABASE_URL and without explicit publicUrl -> falls back to /api/media proxy
    delete process.env.VITE_SUPABASE_URL;
    delete process.env.VITE_SUPABASE_STORAGE_BUCKET;
    expect(resolveMediaUrl(sampleFile)).toBe(`/api/media/${sampleFile}`);

    // Explicit publicUrl object or option skips 302 immediately
    expect(resolveMediaUrl({ path: sampleFile, publicUrl: expectedDirect })).toBe(expectedDirect);
    expect(resolveMediaUrl(sampleFile, { publicUrl: expectedDirect })).toBe(expectedDirect);

    // Public client-safe VITE_SUPABASE_URL + VITE_SUPABASE_STORAGE_BUCKET constructs direct CDN URL
    process.env.VITE_SUPABASE_URL = "https://itmaktnwjgrqekokcjjt.supabase.co/";
    process.env.VITE_SUPABASE_STORAGE_BUCKET = "products";
    expect(resolveMediaUrl(sampleFile)).toBe(expectedDirect);
  });
});
