// Secure token storage boundary.
// Phase 1 stores nothing real (demo mode). Production MUST use secure storage:
// on web, prefer httpOnly cookies set by the server; on native Android, use
// EncryptedSharedPreferences. Never embed secrets or API keys in the client.

const KEY = "fresh_auth_token";

export const tokenStore = {
  get() {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  set(token) {
    try {
      localStorage.setItem(KEY, token);
    } catch {
      /* ignore */
    }
  },
  clear() {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
  },
};