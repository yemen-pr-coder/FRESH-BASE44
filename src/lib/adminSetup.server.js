import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import {
  consumeDistributedRateLimit,
  resetMemoryRateLimitsForTests,
} from "@/lib/rateLimit.server";

export const SETUP_CSRF_COOKIE = "fresh_setup_csrf";
export const SETUP_CSRF_TTL_MS = 15 * 60 * 1000; // 15 minutes
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 5 attempts per minute per IP
const MAX_AUDIT_LOGS = 50;

const recentSetupLogs = [];
let ephemeralCsrfKey = null;
let warnedEphemeralCsrf = false;

function isProductionRuntime() {
  if (process.env.NODE_ENV === "production") return true;
  if (process.env.VERCEL === "1") {
    const vercelEnv = process.env.VERCEL_ENV?.trim().toLowerCase();
    return vercelEnv !== "development";
  }
  return false;
}

function getCsrfSecret() {
  const isProd = isProductionRuntime();
  const configured = process.env.SESSION_SECRET?.trim();
  if (isProd) {
    if (!configured || configured.length < 32) {
      throw new Error("SESSION_SECRET is required in production, min 32 chars");
    }
    return configured;
  }
  if (configured && configured.length >= 32) return configured;
  if (configured && configured.length >= 16) return configured;
  if (!ephemeralCsrfKey) {
    if (!warnedEphemeralCsrf) {
      warnedEphemeralCsrf = true;
      console.warn("[FRESH] SESSION_SECRET missing in development; using ephemeral CSRF signing key.");
    }
    ephemeralCsrfKey = randomBytes(32).toString("hex");
  }
  return ephemeralCsrfKey;
}

function signCsrfData(payload) {
  return createHmac("sha256", getCsrfSecret())
    .update(`setup-csrf:${payload}`)
    .digest("base64url");
}

export function issueSetupCsrfToken(nowMs = Date.now()) {
  const nonce = randomBytes(16).toString("base64url");
  const expMs = nowMs + SETUP_CSRF_TTL_MS;
  const payload = `${nonce}.${expMs}`;
  const sig = signCsrfData(payload);
  return `${payload}.${sig}`;
}

export function verifySetupCsrfPair({ headerOrBodyToken, cookieToken, nowMs = Date.now() }) {
  if (!headerOrBodyToken || !cookieToken) return false;
  const a = Buffer.from(String(headerOrBodyToken).trim(), "utf8");
  const b = Buffer.from(String(cookieToken).trim(), "utf8");
  if (a.length === 0 || a.length !== b.length || !timingSafeEqual(a, b)) {
    return false;
  }

  const parts = String(headerOrBodyToken).trim().split(".");
  if (parts.length !== 3) return false;
  const [nonce, expStr, providedSig] = parts;
  const expMs = Number(expStr);
  if (!nonce || !Number.isFinite(expMs) || nowMs > expMs) {
    return false;
  }

  const expectedSig = signCsrfData(`${nonce}.${expStr}`);
  const sigA = Buffer.from(providedSig, "utf8");
  const sigB = Buffer.from(expectedSig, "utf8");
  return sigA.length === sigB.length && timingSafeEqual(sigA, sigB);
}

export function extractSetupClientIp(request) {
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

export async function consumeSetupRateLimit(ip, nowMs = Date.now(), dbExecutor = null) {
  return consumeDistributedRateLimit({
    bucket: "admin_setup",
    key: ip,
    maxAttempts: RATE_LIMIT_MAX,
    windowMs: RATE_LIMIT_WINDOW_MS,
    nowMs,
    dbExecutor,
  });
}

export function logSetupAttempt({ outcome, status, reason, ip, email }) {
  const entry = {
    timestamp: new Date().toISOString(),
    event: "admin_setup_attempt",
    outcome,
    status,
    reason,
    ip,
    email: email ? String(email).trim().toLowerCase().slice(0, 120) : null,
  };
  recentSetupLogs.unshift(entry);
  if (recentSetupLogs.length > MAX_AUDIT_LOGS) {
    recentSetupLogs.length = MAX_AUDIT_LOGS;
  }
  const line = JSON.stringify(entry);
  if (outcome === "success") {
    console.info(line);
  } else {
    console.warn(line);
  }
}

export function getRecentSetupLogs() {
  return [...recentSetupLogs];
}

export function resetSetupRateLimitForTests() {
  resetMemoryRateLimitsForTests();
  recentSetupLogs.length = 0;
}

export const SetupBodySchema = z
  .object({
    email: z.string().email("البريد الإلكتروني غير صالح").max(255),
    password: z.string().min(8, "كلمة المرور يجب أن لا تقل عن 8 أحرف").max(128),
    confirmPassword: z.string().min(8).max(128).optional(),
    csrfToken: z.string().max(256).optional(),
  })
  .refine((v) => v.confirmPassword === undefined || v.password === v.confirmPassword, {
    message: "كلمتا المرور غير متطابقتين",
  });

export function isSameOriginOrXhr(request) {
  if (request.headers.get("x-requested-with")?.toLowerCase() === "xmlhttprequest") {
    return true;
  }
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  try {
    return Boolean(host) && new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function isSecureRequest(request) {
  try {
    return (
      request?.headers?.get("x-forwarded-proto") === "https" ||
      new URL(request.url).protocol === "https:"
    );
  } catch {
    return false;
  }
}

export function buildCsrfCookieHeader(token, { secure = false, clear = false } = {}) {
  const flags = [
    `${SETUP_CSRF_COOKIE}=${clear ? "" : encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    clear ? "Max-Age=0" : `Max-Age=${Math.floor(SETUP_CSRF_TTL_MS / 1000)}`,
  ];
  if (secure) flags.push("Secure");
  return flags.join("; ");
}
