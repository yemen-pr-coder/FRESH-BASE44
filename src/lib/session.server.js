import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { normalizeRole, SUPER_ADMIN_ROLES } from "@/lib/rbac";
import {
  consumeDistributedRateLimit,
  resetMemoryRateLimitsForTests,
} from "@/lib/rateLimit.server";

const COOKIE_NAME = "fresh_session";
const SESSION_TTL_SEC = 60 * 60 * 24 * 7; // 7 days
const USER_SESSION_CACHE_TTL_MS = 60 * 1000; // 60 seconds
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Ephemeral in-memory secret used ONLY in non-production when SESSION_SECRET is unset.
let ephemeralKey = null;
let warnedEphemeralKey = false;

export function resetSessionSecretForTests() {
  ephemeralKey = null;
  warnedEphemeralKey = false;
}

function isProductionRuntime() {
  if (process.env.NODE_ENV === "production") return true;
  if (process.env.VERCEL === "1") {
    const vercelEnv = process.env.VERCEL_ENV?.trim().toLowerCase();
    return vercelEnv !== "development";
  }
  return false;
}

function getSigningKey() {
  const isProd = isProductionRuntime();
  const configured = process.env.SESSION_SECRET?.trim();
  if (isProd) {
    if (!configured || configured.length < 32) {
      throw new Error("SESSION_SECRET is required in production, min 32 chars");
    }
    return configured;
  }
  if (configured && configured.length >= 32) return configured;
  if (configured && configured.length >= 16) {
    if (!warnedEphemeralKey) {
      warnedEphemeralKey = true;
      console.warn("[FRESH] SESSION_SECRET is shorter than 32 chars; use >= 32 chars before deploying.");
    }
    return configured;
  }
  if (!ephemeralKey) {
    if (!warnedEphemeralKey) {
      warnedEphemeralKey = true;
      console.warn("[FRESH] SESSION_SECRET is not set in development; using ephemeral signing key.");
    }
    ephemeralKey = randomBytes(32).toString("hex");
  }
  return ephemeralKey;
}

function signPayload(payloadB64) {
  return createHmac("sha256", getSigningKey()).update(payloadB64).digest("base64url");
}

export function createSessionToken(user) {
  const nowSec = Math.floor(Date.now() / 1000);
  const cleanName = typeof user.name === "string" ? user.name.trim().slice(0, 120) : "";
  const payload = {
    sub: String(user.id),
    email: String(user.email),
    ...(cleanName ? { name: cleanName } : {}),
    role: normalizeRole(user.role),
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
      ...(typeof parsed.name === "string" && parsed.name.trim()
        ? { name: parsed.name.trim() }
        : {}),
      role: normalizeRole(parsed.role),
    };
  } catch {
    return null;
  }
}

const userSessionCache = new Map();

export function invalidateUserSessionCache(userId) {
  if (userId) {
    userSessionCache.delete(String(userId));
  }
}

export function resetUserSessionCacheForTests() {
  userSessionCache.clear();
}

export function extractClientIp(request) {
  if (!request?.headers) return "local";
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return (
    request.headers.get("cf-connecting-ip")?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "local"
  );
}

export function isSameOriginIfPresent(request) {
  const origin = request?.headers?.get("origin");
  if (!origin) return true;
  let fallbackHost = "";
  try {
    fallbackHost = new URL(request.url).host;
  } catch {
    fallbackHost = "";
  }
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || fallbackHost;
  try {
    return Boolean(host) && new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function consumeAuthRateLimit(
  bucket,
  key,
  maxAttempts = 15,
  windowMs = 60_000,
  nowMs = Date.now(),
  dbExecutor = null,
) {
  return consumeDistributedRateLimit({
    bucket,
    key,
    maxAttempts,
    windowMs,
    nowMs,
    dbExecutor,
  });
}

export function resetAuthRateLimitsForTests() {
  resetMemoryRateLimitsForTests();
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

async function validateSessionUserAgainstDb(tokenUser, { nowMs = Date.now(), fetchUserState } = {}) {
  if (!tokenUser?.id) return null;
  const userId = String(tokenUser.id);
  const hasPgLookup = Boolean(fetchUserState) || (Boolean(process.env.DATABASE_URL?.trim()) && UUID_RE.test(userId));

  if (!hasPgLookup) {
    if (userId === "env-admin" || userId === "claimed-admin-1") {
      return tokenUser;
    }
    const cachedLocal = userSessionCache.get(userId);
    if (cachedLocal && nowMs < cachedLocal.expiresAt) {
      if (cachedLocal.isActive === false) return null;
      return cachedLocal.exists
        ? { ...tokenUser, role: normalizeRole(cachedLocal.role) }
        : tokenUser;
    }
    try {
      const { localEntities } = await import("@/lib/localStore.js");
      const page = await localEntities.User.filter({ id: userId }, { limit: 1 });
      const found = page.items?.[0];
      if (!found) return tokenUser;
      const isActive = found.isActive !== false;
      const liveRole = normalizeRole(found.role);
      userSessionCache.set(userId, {
        exists: true,
        isActive,
        role: liveRole,
        expiresAt: nowMs + USER_SESSION_CACHE_TTL_MS,
      });
      if (!isActive) return null;
      return { ...tokenUser, role: liveRole };
    } catch {
      return tokenUser;
    }
  }

  if (userSessionCache.size > 2000) {
    for (const [k, entry] of userSessionCache.entries()) {
      if (nowMs >= entry.expiresAt) userSessionCache.delete(k);
    }
  }

  const cached = userSessionCache.get(userId);
  if (cached && nowMs < cached.expiresAt) {
    if (!cached.exists || cached.isActive === false) return null;
    return {
      ...tokenUser,
      role: normalizeRole(cached.role),
    };
  }

  let row = null;
  try {
    if (fetchUserState) {
      row = await fetchUserState(userId);
    } else {
      const { getDb, withDbRetry, withTimeout } = await import("@/lib/db/index.ts");
      const { users } = await import("@/lib/db/schema.ts");
      const db = getDb();
      const rows = await withTimeout(
        withDbRetry(() =>
          db
            .select({ id: users.id, role: users.role, isActive: users.isActive })
            .from(users)
            .where(eq(users.id, userId))
            .limit(1),
        ),
        3000,
        "Session user validation query timed out after 3000ms",
      );
      row = rows[0] || null;
    }
  } catch (err) {
    const { getPgErrorCode } = await import("@/lib/db/index.ts");
    if (getPgErrorCode(err) === "42P01") {
      return tokenUser;
    }
    throw err;
  }

  if (!row) {
    userSessionCache.set(userId, {
      exists: false,
      isActive: false,
      role: tokenUser.role,
      expiresAt: nowMs + USER_SESSION_CACHE_TTL_MS,
    });
    return null;
  }

  const liveRole = normalizeRole(row.role);
  const isActive = Boolean(row.isActive);
  userSessionCache.set(userId, {
    exists: true,
    isActive,
    role: liveRole,
    expiresAt: nowMs + USER_SESSION_CACHE_TTL_MS,
  });

  if (!isActive) return null;
  return {
    ...tokenUser,
    role: liveRole,
  };
}

export async function getSessionFromRequest(request, options) {
  if (!request?.headers) return null;
  let tokenUser = null;
  const cookieToken = parseCookieHeader(request.headers.get("cookie"));
  if (cookieToken) {
    tokenUser = verifySessionToken(cookieToken);
  }
  if (!tokenUser) {
    const auth = request.headers.get("authorization");
    if (auth?.startsWith("Bearer ")) {
      tokenUser = verifySessionToken(auth.slice(7).trim());
    }
  }
  if (!tokenUser) return null;
  return validateSessionUserAgainstDb(tokenUser, options);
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

export function hashPasswordScrypt(password) {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = scryptSync(String(password), salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex");
  return `scrypt$16384$8$1$${salt}$${derivedKey}`;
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

// In-memory claimed admin fallback when neither DATABASE_URL nor SEED_ADMIN_PASSWORD is configured.
let claimedPreviewAdmin = null;

export function resetClaimedAdminForTests() {
  claimedPreviewAdmin = null;
}

export async function getAdminSetupStatus() {
  if (process.env.SEED_ADMIN_PASSWORD?.trim()) {
    return { setupRequired: false, reason: "ENV_CONFIGURED" };
  }

  if (process.env.DATABASE_URL?.trim()) {
    try {
      const { getDb } = await import("@/lib/db/index.ts");
      const { users } = await import("@/lib/db/schema.ts");
      const db = getDb();
      const existing = await db
        .select({ id: users.id })
        .from(users)
        .where(inArray(users.role, SUPER_ADMIN_ROLES))
        .limit(1);
      return existing.length > 0
        ? { setupRequired: false, reason: "ADMIN_EXISTS" }
        : { setupRequired: true, reason: "SETUP_REQUIRED" };
    } catch (err) {
      const { getPgErrorCode } = await import("@/lib/db/index.ts");
      if (getPgErrorCode(err) !== "42P01") throw err;
    }
  }

  return claimedPreviewAdmin
    ? { setupRequired: false, reason: "ADMIN_EXISTS" }
    : { setupRequired: true, reason: "SETUP_REQUIRED" };
}

export async function claimFirstAdmin({ email, password }) {
  if (process.env.SEED_ADMIN_PASSWORD?.trim()) {
    throw Object.assign(
      new Error("إعداد المدير الأول مغلق لأن بيانات المدير محددة مسبقاً في متغيرات البيئة"),
      { status: 403, code: "ENV_CONFIGURED" },
    );
  }

  const normalizedEmail = String(email || "").trim().toLowerCase();
  const rawPassword = String(password || "");
  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw Object.assign(new Error("البريد الإلكتروني غير صالح"), { status: 400 });
  }
  if (rawPassword.length < 8 || rawPassword.length > 128) {
    throw Object.assign(new Error("كلمة المرور يجب أن تكون بين 8 و 128 حرفاً"), { status: 400 });
  }

  const passwordHash = hashPasswordScrypt(rawPassword);

  if (process.env.DATABASE_URL?.trim()) {
    try {
      const { getDb } = await import("@/lib/db/index.ts");
      const { roles, users } = await import("@/lib/db/schema.ts");
      const db = getDb();

      return await db.transaction(async (tx) => {
        await tx
          .insert(roles)
          .values({ name: "admin", description: "مدير النظام الكامل" })
          .onConflictDoNothing({ target: roles.name });

        const existingAdmin = await tx
          .select({ id: users.id })
          .from(users)
          .where(inArray(users.role, SUPER_ADMIN_ROLES))
          .limit(1);
        if (existingAdmin.length > 0) {
          throw Object.assign(
            new Error("تم إنشاء حساب مدير بالفعل — صفحة الإعداد الأولي مغلقة"),
            { status: 403, code: "SETUP_LOCKED" },
          );
        }

        const [created] = await tx
          .insert(users)
          .values({
            email: normalizedEmail,
            passwordHash,
            role: "admin",
            isActive: true,
          })
          .returning({ id: users.id, email: users.email, role: users.role });

        return created;
      });
    } catch (err) {
      const { getPgErrorCode } = await import("@/lib/db/index.ts");
      if (getPgErrorCode(err) === "42P01") {
        throw Object.assign(
          new Error("جداول قاعدة البيانات غير مهيأة بعد — شغّل npm run db:migrate && npm run seed أولاً"),
          { status: 503, code: "DB_NOT_MIGRATED" },
        );
      }
      throw err;
    }
  }

  if (claimedPreviewAdmin) {
    throw Object.assign(
      new Error("تم إنشاء حساب مدير بالفعل — صفحة الإعداد الأولي مغلقة"),
      { status: 403, code: "SETUP_LOCKED" },
    );
  }

  claimedPreviewAdmin = {
    id: "claimed-admin-1",
    email: normalizedEmail,
    passwordHash,
    role: "admin",
    isActive: true,
  };
  return { id: claimedPreviewAdmin.id, email: claimedPreviewAdmin.email, role: "admin" };
}

export async function registerCustomerAccount({ name, email, password }) {
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const cleanName = String(name || "").trim().slice(0, 120);
  const rawPassword = String(password || "");

  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw Object.assign(new Error("البريد الإلكتروني غير صالح"), { status: 400 });
  }
  if (rawPassword.length < 8 || rawPassword.length > 128) {
    throw Object.assign(new Error("كلمة المرور يجب أن تكون بين 8 و 128 حرفاً"), { status: 400 });
  }

  const passwordHash = hashPasswordScrypt(rawPassword);

  if (process.env.DATABASE_URL?.trim()) {
    try {
      const { getDb } = await import("@/lib/db/index.ts");
      const { roles, users } = await import("@/lib/db/schema.ts");
      const db = getDb();

      return await db.transaction(async (tx) => {
        await tx
          .insert(roles)
          .values({ name: "customer", description: "عميل المتجر" })
          .onConflictDoNothing({ target: roles.name });

        const existing = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, normalizedEmail))
          .limit(1);

        if (existing.length > 0) {
          throw Object.assign(
            new Error("البريد الإلكتروني مسجّل بالفعل — يمكنك تسجيل الدخول"),
            { status: 409, code: "EMAIL_EXISTS" },
          );
        }

        const [created] = await tx
          .insert(users)
          .values({
            email: normalizedEmail,
            passwordHash,
            role: "customer",
            isActive: true,
          })
          .returning({ id: users.id, email: users.email, role: users.role });

        return {
          id: created.id,
          email: created.email,
          ...(cleanName ? { name: cleanName } : {}),
          role: created.role,
        };
      });
    } catch (err) {
      if (err?.code === "EMAIL_EXISTS") throw err;
      const { getPgErrorCode } = await import("@/lib/db/index.ts");
      const pgCode = getPgErrorCode(err);
      if (pgCode === "23505") {
        throw Object.assign(
          new Error("البريد الإلكتروني مسجّل بالفعل — يمكنك تسجيل الدخول"),
          { status: 409, code: "EMAIL_EXISTS" },
        );
      }
      if (pgCode !== "42P01") throw err;
      // Fall back to preview store when DATABASE_URL points to an unmigrated DB
    }
  }

  const { localEntities } = await import("@/lib/localStore.js");
  const existingLocal = await localEntities.User.filter(
    { email: normalizedEmail },
    { limit: 1 },
  );
  if (existingLocal.items.length > 0) {
    throw Object.assign(
      new Error("البريد الإلكتروني مسجّل بالفعل — يمكنك تسجيل الدخول"),
      { status: 409, code: "EMAIL_EXISTS" },
    );
  }

  const created = await localEntities.User.create({
    email: normalizedEmail,
    ...(cleanName ? { name: cleanName } : {}),
    passwordHash,
    role: "customer",
    isActive: true,
  });

  return {
    id: created.id,
    email: created.email,
    ...(cleanName ? { name: cleanName } : {}),
    role: created.role,
  };
}

export async function authenticateUserCredentials(email, password) {
  const normalizedEmail = String(email || "").trim().toLowerCase();
  if (!normalizedEmail || !password) return null;

  const envEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const envPassword = process.env.SEED_ADMIN_PASSWORD?.trim();
  const matchesEnvAdmin = (() => {
    if (!envEmail || !envPassword || envEmail !== normalizedEmail) return false;
    const a = Buffer.from(password, "utf8");
    const b = Buffer.from(envPassword, "utf8");
    return a.length === b.length && timingSafeEqual(a, b);
  })();

  // 1. Verify against PostgreSQL users table when DATABASE_URL is configured
  if (process.env.DATABASE_URL?.trim()) {
    try {
      const { getDb } = await import("@/lib/db/index.ts");
      const { roles, users } = await import("@/lib/db/schema.ts");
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

      if (found) {
        if (!found.isActive) return null;
        if (verifyScryptHash(password, found.passwordHash)) {
          return { id: found.id, email: found.email, role: found.role };
        }
        return null;
      }

      if (matchesEnvAdmin) {
        const passwordHash = hashPasswordScrypt(envPassword);
        await db
          .insert(roles)
          .values({ name: "admin", description: "مدير النظام الكامل" })
          .onConflictDoNothing({ target: roles.name });
        await db
          .insert(users)
          .values({
            email: envEmail,
            passwordHash,
            role: "admin",
            isActive: true,
          })
          .onConflictDoNothing({ target: users.email });
        const [provisioned] = await db
          .select({ id: users.id, email: users.email, role: users.role, isActive: users.isActive })
          .from(users)
          .where(eq(users.email, envEmail))
          .limit(1);
        if (provisioned && provisioned.isActive) {
          return { id: provisioned.id, email: provisioned.email, role: provisioned.role };
        }
      }

      return null;
    } catch (err) {
      const { getPgErrorCode } = await import("@/lib/db/index.ts");
      if (getPgErrorCode(err) !== "42P01") throw err;
    }
  }

  // 2. Configured server env admin credentials when DB is absent/unmigrated
  if (matchesEnvAdmin) {
    return { id: "env-admin", email: envEmail, role: "admin" };
  }

  // 3. Fallback to first-run claimed preview admin if /admin/setup has been completed
  if (
    claimedPreviewAdmin &&
    claimedPreviewAdmin.email === normalizedEmail &&
    verifyScryptHash(password, claimedPreviewAdmin.passwordHash)
  ) {
    return {
      id: claimedPreviewAdmin.id,
      email: claimedPreviewAdmin.email,
      role: claimedPreviewAdmin.role,
    };
  }

  // 4. Preview local store users (registered customers when DATABASE_URL is unset/unmigrated)
  const { localEntities } = await import("@/lib/localStore.js");
  const localPage = await localEntities.User.filter(
    { email: normalizedEmail },
    { limit: 1 },
  );
  const localUser = localPage.items?.[0];
  if (
    localUser &&
    localUser.isActive !== false &&
    localUser.passwordHash &&
    verifyScryptHash(password, localUser.passwordHash)
  ) {
    return {
      id: localUser.id,
      email: localUser.email,
      ...(localUser.name ? { name: localUser.name } : {}),
      role: localUser.role,
    };
  }

  return null;
}
