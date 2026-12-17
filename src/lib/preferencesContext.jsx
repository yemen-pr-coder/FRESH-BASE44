import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "next-themes";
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
 * - Persists cleanly to localStorage inside effects (never during render).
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

  useEffect(() => {
    setPrefs(loadGuestPreferences());
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready) setTheme(prefs.theme);
  }, [ready, prefs.theme, setTheme]);

  useEffect(() => {
    if (ready) saveGuestPreferences(prefs);
  }, [ready, prefs]);

  useEffect(() => {
    if (!isAuthenticated || !user?.prefs) return;
    setPrefs((prev) => mergePreferences(prev, user.prefs));
  }, [isAuthenticated, user?.id, user?.prefs]);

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