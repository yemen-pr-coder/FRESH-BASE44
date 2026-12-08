import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import {
  DEFAULT_PREFERENCES,
  loadGuestPreferences,
  saveGuestPreferences,
  mergePreferences,
  normalizePreferences,
  normalizeTheme,
} from "@/lib/preferences";

const PreferencesContext = createContext(null);

/**
 * Application preference store.
 * - The theme is applied through next-themes (which owns the pre-paint class).
 * - Guests persist to localStorage; a signed-in customer also persists to their
 *   own user record via `auth.updateMe` (per-user, never store-wide).
 * - A signed-in user's saved server preference wins over local, so it follows
 *   them across devices without leaking to other customers.
 * Everything that touches storage runs inside effects, never during render.
 */
export function PreferencesProvider({ children }) {
  const { setTheme } = useTheme();
  const { user, isAuthenticated } = useAuth();

  const [prefs, setPrefs] = useState(DEFAULT_PREFERENCES);
  const [ready, setReady] = useState(false);
  const prefsRef = useRef(prefs);
  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);

  // 1. Load the stored preference once, after mount.
  useEffect(() => {
    setPrefs(loadGuestPreferences());
    setReady(true);
  }, []);

  // 2. Apply the theme through next-themes once preferences are loaded.
  useEffect(() => {
    if (ready) setTheme(prefs.theme);
  }, [ready, prefs.theme, setTheme]);

  // 3. Mirror to local storage on every change (covers guests and reloads).
  useEffect(() => {
    if (ready) saveGuestPreferences(prefs);
  }, [ready, prefs]);

  // 4. When a signed-in user resolves, their saved preference (if any) wins.
  useEffect(() => {
    if (!isAuthenticated || !user) return;
    if (!user.prefs) return;
    setPrefs((prev) => mergePreferences(prev, user.prefs));
  }, [isAuthenticated, user?.id]);

  const value = useMemo(() => {
    const apply = (patch) => {
      const next = normalizePreferences({
        ...prefsRef.current,
        ...patch,
        notifications: { ...prefsRef.current.notifications, ...(patch.notifications || {}) },
      });
      prefsRef.current = next;
      setPrefs(next);
      saveGuestPreferences(next);
      if (isAuthenticated) base44.auth.updateMe({ prefs: next }).catch(() => {});
      return next;
    };
    return {
      isAuthenticated,
      preferences: prefs,
      setThemePreference: (theme) => apply({ theme: normalizeTheme(theme) }),
      setNotificationPreference: (patch) => apply({ notifications: patch }),
    };
  }, [prefs, isAuthenticated]);

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences() {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error("usePreferences must be used within <PreferencesProvider>");
  return ctx;
}