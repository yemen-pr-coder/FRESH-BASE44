// Pure, framework-free preference logic. Kept free of React and storage APIs
// (storage is injected) so it is unit-tested and shared by the provider and the
// Settings Center. The provider owns React state; this module owns the rules.

export const THEMES = ["light", "dark", "system"];
export const PREFERENCES_STORAGE_KEY = "fresh_prefs_v1";

// Shape returned by normalizePreferences() with everything at its default.
export const DEFAULT_PREFERENCES = {
  theme: "system",
  notifications: { orderUpdates: true, promoOffers: true },
};

export function isValidTheme(theme) {
  return THEMES.includes(theme);
}

export function normalizeTheme(theme) {
  return isValidTheme(theme) ? theme : DEFAULT_PREFERENCES.theme;
}

// Missing/falsey input defaults both switches ON; an explicit `false` is kept.
export function normalizeNotifications(input) {
  const src = input && typeof input === "object" ? input : {};
  return {
    orderUpdates: src.orderUpdates !== false,
    promoOffers: src.promoOffers !== false,
  };
}

export function normalizePreferences(input) {
  const src = input && typeof input === "object" ? input : {};
  return {
    theme: normalizeTheme(src.theme),
    notifications: normalizeNotifications(src.notifications),
  };
}

// Server-saved preferences win over local ones so a signed-in customer's choice
// follows them across devices. Absent or invalid server fields fall back to local.
export function mergePreferences(local, server) {
  const l = normalizePreferences(local);
  if (!server || typeof server !== "object") return l;
  const s = normalizePreferences(server);
  return {
    theme: isValidTheme(server.theme) ? s.theme : l.theme,
    notifications: {
      orderUpdates:
        typeof server?.notifications?.orderUpdates === "boolean"
          ? s.notifications.orderUpdates
          : l.notifications.orderUpdates,
      promoOffers:
        typeof server?.notifications?.promoOffers === "boolean"
          ? s.notifications.promoOffers
          : l.notifications.promoOffers,
    },
  };
}

function resolveStorage(storage) {
  if (storage) return storage;
  return typeof localStorage !== "undefined" ? localStorage : null;
}

// Guests (and every load) read the local preference; corrupt/absent data is safe.
export function loadGuestPreferences(storage) {
  const s = resolveStorage(storage);
  if (!s) return normalizePreferences(null);
  try {
    const raw = s.getItem(PREFERENCES_STORAGE_KEY);
    return normalizePreferences(raw ? JSON.parse(raw) : null);
  } catch {
    return normalizePreferences(null);
  }
}

export function saveGuestPreferences(prefs, storage) {
  const s = resolveStorage(storage);
  if (!s) return;
  try {
    s.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(normalizePreferences(prefs)));
  } catch {
    /* storage full or blocked — preference simply does not persist */
  }
}