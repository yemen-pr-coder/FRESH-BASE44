import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildSessionCookieHeader,
  createSessionToken,
  getSessionFromRequest,
  verifySessionToken,
} from "../session.server";
import { localEntities } from "../localStore";

describe("session security & signed cookies", () => {
  it("creates and verifies HMAC-signed session tokens and rejects tampering", () => {
    const token = createSessionToken({
      id: "admin-1",
      email: "admin@fresh.sa",
      role: "admin",
    });

    const verified = verifySessionToken(token);
    expect(verified).toEqual({
      id: "admin-1",
      email: "admin@fresh.sa",
      role: "admin",
    });

    const [payloadB64, sig] = token.split(".");
    const tamperedPayload = Buffer.from(
      JSON.stringify({ sub: "admin-1", email: "attacker@fresh.sa", role: "admin", exp: 9999999999 }),
      "utf8",
    ).toString("base64url");

    expect(verifySessionToken(`${tamperedPayload}.${sig}`)).toBeNull();
    expect(verifySessionToken(`${payloadB64}.invalid-sig`)).toBeNull();
    expect(verifySessionToken("not-a-valid-token")).toBeNull();
  });

  it("reads signed session strictly from HttpOnly cookie or Bearer header", async () => {
    const token = createSessionToken({
      id: "u-99",
      email: "manager@fresh.sa",
      role: "admin",
    });
    const req = new Request("https://fresh.sa/api/auth/me", {
      headers: { cookie: `fresh_session=${encodeURIComponent(token)}` },
    });
    expect((await getSessionFromRequest(req))?.email).toBe("manager@fresh.sa");

    const cookieHeader = buildSessionCookieHeader(token, { secure: true });
    expect(cookieHeader).toContain("HttpOnly");
    expect(cookieHeader).toContain("SameSite=Lax");
    expect(cookieHeader).toContain("Secure");
  });
});

describe("independent local store & Base44 DB disconnection", () => {
  it("serves products and categories independently without external database calls", async () => {
    const { items } = await localEntities.Product.filter({ active: true }, { limit: 20 });
    expect(items.length).toBeGreaterThanOrEqual(14);
    for (const p of items) {
      expect(p.image).toMatch(/^\/products\/[a-z0-9_-]+\.svg$/);
    }
  });

  it("has zero Base44 entity schemas, Base44 SDK calls, or Base44 CDN URLs in source", () => {
    const entitiesDir = join(process.cwd(), "base44", "entities");
    if (existsSync(entitiesDir)) {
      const files = readdirSync(entitiesDir).filter((f) => f.endsWith(".jsonc"));
      expect(files).toEqual([]);
    }

    const demoData = readFileSync(join(process.cwd(), "src", "lib", "demoData.js"), "utf8");
    expect(demoData).not.toContain("media.base44.com");
    expect(demoData).not.toContain("unsplash.com");

    const authMiddleware = readFileSync(
      join(process.cwd(), "src", "lib", "auth-middleware.js"),
      "utf8",
    );
    expect(authMiddleware).not.toContain("createClientFromRequest");
    expect(authMiddleware).not.toContain("Base44-App-Id");
    expect(authMiddleware).not.toContain("getBase44");
    expect(authMiddleware).not.toContain("base44RequestMiddleware");
    expect(authMiddleware).toContain("getAuth");
    expect(authMiddleware).toContain("authRequestMiddleware");

    expect(existsSync(join(process.cwd(), "src", "api", "authClient.js"))).toBe(true);
    expect(existsSync(join(process.cwd(), "src", "api", "base44Client.js"))).toBe(false);

    const startSrc = readFileSync(join(process.cwd(), "src", "start.js"), "utf8");
    expect(startSrc).toContain("authRequestMiddleware");
    expect(startSrc).not.toContain("base44");
  });
});
