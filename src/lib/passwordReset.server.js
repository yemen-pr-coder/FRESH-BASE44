import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { getResendConfig, sendPasswordResetEmail } from "@/lib/email.server";
import { hashPasswordScrypt, invalidateUserSessionCache } from "@/lib/session.server";

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes
const GENERIC_FORGOT_PASSWORD_MESSAGE =
  "إذا كان البريد الإلكتروني مسجلاً لدينا، فستصلك رسالة تحتوي على رابط إعادة تعيين كلمة المرور خلال لحظات.";

export function hashResetToken(rawToken) {
  return createHash("sha256").update(String(rawToken || "")).digest("hex");
}

function resolveSafeResetBaseUrl(origin) {
  const candidates = [origin, process.env.VITE_SITE_URL];
  for (const candidate of candidates) {
    const clean = String(candidate || "").trim().replace(/\/+$/, "");
    if (!clean) continue;
    try {
      const parsed = new URL(clean);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.origin;
      }
    } catch {
      // Try next candidate
    }
  }
  return "https://fresh.sa";
}

export async function requestPasswordReset(
  { email, origin },
  { dbExecutor = null, fetchImpl = globalThis.fetch } = {},
) {
  const cfg = getResendConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      status: 503,
      code: "EMAIL_NOT_CONFIGURED",
      message: "خدمة استعادة كلمة المرور عبر البريد غير مفعّلة حالياً — تواصل مع الدعم",
    };
  }

  const normalizedEmail = String(email || "").trim().toLowerCase();
  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw Object.assign(new Error("البريد الإلكتروني غير صالح"), { status: 400 });
  }

  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = hashResetToken(rawToken);
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

  let targetUser = null;
  let usedPostgres = false;

  if (dbExecutor || process.env.DATABASE_URL?.trim()) {
    try {
      const db = dbExecutor || (await import("@/lib/db/index.ts")).getDb();
      const { users, passwordResetTokens } = await import("@/lib/db/schema.ts");
      usedPostgres = true;

      const [found] = await db
        .select({ id: users.id, email: users.email, isActive: users.isActive })
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);

      if (found && found.isActive) {
        await db.insert(passwordResetTokens).values({
          userId: found.id,
          tokenHash,
          expiresAt,
        });
        targetUser = { id: found.id, email: found.email };
      }
    } catch (err) {
      if (dbExecutor) throw err;
      const { getPgErrorCode } = await import("@/lib/db/index.ts");
      if (getPgErrorCode(err) !== "42P01") throw err;
      usedPostgres = false;
    }
  }

  if (!usedPostgres) {
    const { localEntities } = await import("@/lib/localStore.js");
    const page = await localEntities.User.filter({ email: normalizedEmail }, { limit: 1 });
    const localUser = page.items?.[0];
    if (localUser && localUser.isActive !== false) {
      await localEntities.PasswordResetToken.create({
        userId: localUser.id,
        tokenHash,
        expiresAt: expiresAt.toISOString(),
        usedAt: null,
      });
      targetUser = { id: localUser.id, email: localUser.email };
    }
  }

  // Always return a uniform message to prevent account email enumeration.
  if (!targetUser) {
    return {
      ok: true,
      status: 200,
      sent: false,
      message: GENERIC_FORGOT_PASSWORD_MESSAGE,
    };
  }

  const baseUrl = resolveSafeResetBaseUrl(origin);
  const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
  await sendPasswordResetEmail({ to: targetUser.email, resetUrl }, { fetchImpl });

  return {
    ok: true,
    status: 200,
    sent: true,
    message: GENERIC_FORGOT_PASSWORD_MESSAGE,
  };
}

export async function completePasswordReset(
  { token, newPassword },
  { dbExecutor = null } = {},
) {
  const cleanToken = String(token || "").trim();
  const rawPassword = String(newPassword || "");

  if (cleanToken.length < 16 || cleanToken.length > 256) {
    throw Object.assign(new Error("رمز الاستعادة غير صالح أو منتهي الصلاحية"), {
      status: 400,
      code: "INVALID_RESET_TOKEN",
    });
  }
  if (rawPassword.length < 8 || rawPassword.length > 128) {
    throw Object.assign(new Error("كلمة المرور يجب أن تكون بين 8 و 128 حرفاً"), {
      status: 400,
      code: "INVALID_PASSWORD",
    });
  }

  const tokenHash = hashResetToken(cleanToken);
  const newPasswordHash = hashPasswordScrypt(rawPassword);
  const now = new Date();
  let usedPostgres = false;

  if (dbExecutor || process.env.DATABASE_URL?.trim()) {
    try {
      const db = dbExecutor || (await import("@/lib/db/index.ts")).getDb();
      const { auditLogs, passwordResetTokens, users } = await import("@/lib/db/schema.ts");
      usedPostgres = true;

      const updatedUserId = await db.transaction(async (tx) => {
        const [consumed] = await tx
          .update(passwordResetTokens)
          .set({ usedAt: now })
          .where(
            and(
              eq(passwordResetTokens.tokenHash, tokenHash),
              isNull(passwordResetTokens.usedAt),
              gt(passwordResetTokens.expiresAt, now),
            ),
          )
          .returning({ userId: passwordResetTokens.userId });

        if (!consumed?.userId) {
          throw Object.assign(new Error("رابط استعادة كلمة المرور غير صالح أو منتهي الصلاحية"), {
            status: 400,
            code: "INVALID_RESET_TOKEN",
          });
        }

        await tx
          .update(users)
          .set({ passwordHash: newPasswordHash, updatedAt: now })
          .where(eq(users.id, consumed.userId));

        await tx.insert(auditLogs).values({
          userId: consumed.userId,
          action: "PASSWORD_RESET_COMPLETED",
          entity: "users",
          entityId: consumed.userId,
          newValues: { method: "email_reset_token" },
        });

        return consumed.userId;
      });

      invalidateUserSessionCache(updatedUserId);
      return {
        ok: true,
        message: "تم تحديث كلمة المرور بنجاح. يمكنك تسجيل الدخول الآن.",
      };
    } catch (err) {
      if (err?.code === "INVALID_RESET_TOKEN") throw err;
      if (dbExecutor) throw err;
      const { getPgErrorCode } = await import("@/lib/db/index.ts");
      if (getPgErrorCode(err) !== "42P01") throw err;
      usedPostgres = false;
    }
  }

  if (!usedPostgres) {
    const { localEntities } = await import("@/lib/localStore.js");
    const page = await localEntities.PasswordResetToken.filter({ tokenHash }, { limit: 1 });
    const record = page.items?.[0];
    if (
      !record ||
      record.usedAt ||
      !record.expiresAt ||
      new Date(record.expiresAt).getTime() <= now.getTime()
    ) {
      throw Object.assign(new Error("رابط استعادة كلمة المرور غير صالح أو منتهي الصلاحية"), {
        status: 400,
        code: "INVALID_RESET_TOKEN",
      });
    }

    await localEntities.PasswordResetToken.update(record.id, { usedAt: now.toISOString() });
    await localEntities.User.update(record.userId, { passwordHash: newPasswordHash });
    invalidateUserSessionCache(record.userId);
  }

  return {
    ok: true,
    message: "تم تحديث كلمة المرور بنجاح. يمكنك تسجيل الدخول الآن.",
  };
}
