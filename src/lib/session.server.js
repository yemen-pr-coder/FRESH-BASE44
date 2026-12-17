import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";

const COOKIE_NAME = "fresh_session";
const SESSION_TTL_SEC = 60 * 60 * 24 * 7; // 7 days

// Ephemeral in-memory secret used only when SESSION_SECRET is unset (dev/preview).
// Never hardcoded so credentials/tokens are never guessable from source code.
let ephemeralKey = null;
function getSigningKey() {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) return configured;
  if (!ephemeralKey) {
    ephemeralKey = randomBytes(32).toString("hex");
  }
  return ephemeralKey;
}

function signPayload(payloadB64) {
  return createHmac("sha256", getSigningKey()).update(payloadB64).digest("base64url");
}

export function createSessionToken(user) {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    sub: String(user.id),
    email: String(user.email),
    role: user.role === "admin" ? "admin" : "customer",
    exp: nowSec + SESSION_TTL_SEC,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signPayload(payloadB64);
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, providedSig] = parts;
  const expectedSig = signPayload(payloadB64);
  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (!parsed?.sub || !parsed?.exp || Math.floor(Date.now() / 1000) > parsed.exp) {
      return null;
    }
    return {
      id: parsed.sub,
      email: parsed.email,
      role: parsed.role === "admin" ? "admin" : "customer",
    };
  } catch {
    return null;
  }
}

export function parseCookieHeader(cookieHeader, name = COOKIE_NAME) {
  if (!cookieHeader || typeof cookieHeader !== "string") return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export function getSessionFromRequest(request) {
  if (!request?.headers) return null;
  const cookieToken = parseCookieHeader(request.headers.get("cookie"));
  if (cookieToken) {
    const user = verifySessionToken(cookieToken);
    if (user) return user;
  }
  const auth = request.headers.get("authorization");
  if (auth?.startsWith("Bearer ")) {
    return verifySessionToken(auth.slice(7).trim());
  }
  return null;
}

export function buildSessionCookieHeader(token, { clear = false, secure = false } = {}) {
  const flags = [
    `${COOKIE_NAME}=${clear ? "" : encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    clear ? "Max-Age=0" : `Max-Age=${SESSION_TTL_SEC}`,
  ];
  if (secure) flags.push("Secure");
  return flags.join("; ");
}

export function verifyScryptHash(password, storedHash) {
  if (!password || !storedHash || typeof storedHash !== "string") return false;
  const parts = storedHash.split("$");
  // Format: scrypt$N$r$p$salt$hashHex
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = parts[4];
  const expectedHex = parts[5];
  if (!salt || !expectedHex || !Number.isFinite(N)) return false;

  try {
    const expected = Buffer.from(expectedHex, "hex");
    const derived = scryptSync(password, salt, expected.length, { N, r, p });
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export async function authenticateUserCredentials(email, password) {
  const normalizedEmail = String(email || "").trim().toLowerCase();
  if (!normalizedEmail || !password) return null;

  // 1. Verify against PostgreSQL users table when DATABASE_URL is configured
  if (process.env.DATABASE_URL) {
    const { getDb } = await import("@/lib/db/index.ts");
    const { users } = await import("@/lib/db/schema.ts");
    const db = getDb();
    const [found] = await db
      .select({
        id: users.id,
        email: users.email,
        passwordHash: users.passwordHash,
        role: users.role,
        isActive: users.isActive,
      })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (found && found.isActive && verifyScryptHash(password, found.passwordHash)) {
      return { id: found.id, email: found.email, role: found.role };
    }
    return null;
  }

  // 2. Fallback when DATABASE_URL is unset: verify strictly against configured server env vars
  const envEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const envPassword = process.env.SEED_ADMIN_PASSWORD?.trim();
  if (!envEmail || !envPassword) return null;

  const emailMatches = envEmail === normalizedEmail;
  const a = Buffer.from(password, "utf8");
  const b = Buffer.from(envPassword, "utf8");
  const pwMatches = a.length === b.length && timingSafeEqual(a, b);
  if (emailMatches && pwMatches) {
    return { id: "env-admin", email: envEmail, role: "admin" };
  }
  return null;
}
