// Independent client auth adapter.
// Uses our own server-side signed session endpoints (/api/auth/*) via standard fetch.

const localAuth = {
  hasToken: () => {
    // Session cookies are HttpOnly; on the client we probe /api/auth/me once.
    return typeof window !== "undefined";
  },
  me: async () => {
    const res = await fetch("/api/auth/me", { credentials: "same-origin" });
    if (res.status === 401 || res.status === 403) {
      throw Object.assign(new Error("Unauthorized"), { status: res.status });
    }
    if (!res.ok) {
      throw Object.assign(new Error("Auth check failed"), { status: res.status });
    }
    const data = await res.json();
    if (!data?.user) {
      throw Object.assign(new Error("Unauthorized"), { status: 401 });
    }
    return data.user;
  },
  updateMe: async () => ({}),
  setToken: () => {
    // Sessions are stored strictly in server-signed HttpOnly cookies.
  },
  logout: async (redirectUrl) => {
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    } catch {
      // Ignore network hiccup on logout
    }
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("fresh_access_token");
      window.localStorage.removeItem("token");
      if (redirectUrl) window.location.assign(redirectUrl);
    }
  },
  redirectToLogin: (returnTo) => {
    if (typeof window !== "undefined") {
      const target = returnTo ? `/login?returnTo=${encodeURIComponent(returnTo)}` : "/login";
      window.location.assign(target);
    }
  },
  loginViaEmailPassword: async (email, password) => {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || "بيانات الدخول غير صحيحة");
    }
    return data.user;
  },
  register: async ({ name, email, password }) => {
    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ name, email, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw Object.assign(new Error(data?.error || "تعذر إنشاء الحساب"), {
        status: res.status,
        code: data?.code,
      });
    }
    return data.user;
  },
  verifyOtp: async () => {
    throw new Error("التحقق غير مفعل حالياً.");
  },
  resendOtp: async () => {},
  resetPassword: async ({ resetToken, newPassword }) => {
    const res = await fetch("/api/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ token: resetToken, newPassword }),
    });
    const data = await res.json().catch(() => ({}));
    return {
      ok: Boolean(res.ok && data?.ok),
      message:
        data?.message ||
        data?.error ||
        (res.ok ? "تم تحديث كلمة المرور بنجاح." : "تعذر إعادة تعيين كلمة المرور"),
      ...(data?.code ? { code: data.code } : {}),
    };
  },
  resetPasswordRequest: async (email) => {
    const res = await fetch("/api/auth/forgot-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ email }),
    });
    const data = await res.json().catch(() => ({}));
    return {
      ok: Boolean(res.ok && data?.ok),
      message:
        data?.message ||
        data?.error ||
        (res.ok ? "تم إرسال تعليمات استعادة كلمة المرور إلى بريدك الإلكتروني." : "قريباً — تواصل مع الدعم"),
      ...(data?.code ? { code: data.code } : {}),
    };
  },
  loginWithProvider: () => {
    if (typeof window !== "undefined") {
      window.location.assign("/login");
    }
  },
};

export const auth = localAuth;

export const authClient = {
  auth: localAuth,
};
