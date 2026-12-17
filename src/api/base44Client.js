// Independent client auth adapter.
// Does NOT connect to any external Base44 database or Base44 app ID.
// Uses our own server-side signed session endpoint via standard fetch.

const localAuth = {
  hasToken: () => {
    // Session cookies are HttpOnly; on the client we always probe /api/auth/me once.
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
  logout: async (redirectUrl) => {
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    } catch {
      // Ignore network hiccup on logout
    }
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("base44_access_token");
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
  register: async () => {
    throw new Error("التسجيل الذاتي مغلق حالياً — يمكنك الطلب كضيف مباشرة بدون حساب.");
  },
  verifyOtp: async () => {
    throw new Error("التحقق غير مفعل حالياً.");
  },
  resendOtp: async () => {},
  resetPassword: async () => {
    throw new Error("يرجى التواصل مع إدارة المتجر لإعادة تعيين كلمة المرور.");
  },
  resetPasswordRequest: async () => {
    throw new Error("يرجى التواصل مع إدارة المتجر لإعادة تعيين كلمة المرور.");
  },
  loginWithProvider: () => {
    if (typeof window !== "undefined") {
      window.location.assign("/login");
    }
  },
};

export const base44 = {
  auth: localAuth,
};
