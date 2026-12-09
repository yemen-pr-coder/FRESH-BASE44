import { createClient } from "@base44/sdk";
import { getAppParams } from "@/lib/app-params";

const { appId, token, functionsVersion, appBaseUrl } = getAppParams();

const realClient = appId
  ? createClient({ appId, token: token ?? undefined, functionsVersion, serverUrl: "", appBaseUrl })
  : null;

const fallbackAuth = {
  hasToken: () => false,
  me: async () => null,
  updateMe: async () => ({}),
  logout: (redirectUrl) => {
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
  loginViaEmailPassword: async () => {
    throw new Error("خدمة المصادقة غير متوفرة في الوضع المحلي");
  },
  register: async () => {
    throw new Error("خدمة التسجيل غير متوفرة في الوضع المحلي");
  },
  verifyOtp: async () => {
    throw new Error("خدمة التحقق غير متوفرة في الوضع المحلي");
  },
  resendOtp: async () => {},
  resetPassword: async () => {},
  loginWithProvider: () => {},
};

export const base44 = realClient ?? {
  auth: fallbackAuth,
};
