import { describe, it, expect } from "vitest";
import {
  THEMES,
  DEFAULT_PREFERENCES,
  PREFERENCES_STORAGE_KEY,
  isValidTheme,
  normalizeTheme,
  normalizeNotifications,
  normalizePreferences,
  mergePreferences,
  loadGuestPreferences,
  saveGuestPreferences,
} from "../preferences";

function memStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, v),
  };
}

describe("theme selection", () => {
  it("accepts exactly the three supported modes", () => {
    expect(THEMES).toEqual(["light", "dark", "system"]);
    for (const t of THEMES) expect(isValidTheme(t)).toBe(true);
  });

  it("rejects unknown modes", () => {
    expect(isValidTheme("blue")).toBe(false);
    expect(isValidTheme(undefined)).toBe(false);
  });

  it("falls back to system for an unknown mode and keeps a valid one", () => {
    expect(normalizeTheme("nope")).toBe("system");
    expect(normalizeTheme("dark")).toBe("dark");
    expect(normalizeTheme("light")).toBe("light");
  });
});

describe("notification preferences", () => {
  it("defaults both switches on", () => {
    expect(normalizeNotifications(undefined)).toEqual({ orderUpdates: true, promoOffers: true });
  });

  it("preserves an explicit opt-out", () => {
    expect(normalizeNotifications({ orderUpdates: false })).toEqual({
      orderUpdates: false,
      promoOffers: true,
    });
  });
});

describe("mergePreferences (server wins for signed-in users)", () => {
  it("returns local prefs when the server has nothing", () => {
    const local = { theme: "dark", notifications: { orderUpdates: false, promoOffers: true } };
    expect(mergePreferences(local, undefined)).toEqual(local);
  });

  it("lets saved server values override local ones", () => {
    const local = { theme: "light", notifications: { orderUpdates: true, promoOffers: true } };
    const server = { theme: "dark", notifications: { orderUpdates: false, promoOffers: true } };
    const merged = mergePreferences(local, server);
    expect(merged.theme).toBe("dark");
    expect(merged.notifications.orderUpdates).toBe(false);
  });

  it("ignores an invalid server theme but still applies valid server notifications", () => {
    const merged = mergePreferences(
      { theme: "light", notifications: DEFAULT_PREFERENCES.notifications },
      { theme: "neon", notifications: { promoOffers: false } }
    );
    expect(merged.theme).toBe("light");
    expect(merged.notifications.promoOffers).toBe(false);
  });
});

describe("guest preference persistence", () => {
  it("round-trips through storage", () => {
    const s = memStorage();
    saveGuestPreferences(
      { theme: "dark", notifications: { orderUpdates: false, promoOffers: false } },
      s
    );
    expect(loadGuestPreferences(s)).toEqual({
      theme: "dark",
      notifications: { orderUpdates: false, promoOffers: false },
    });
  });

  it("returns defaults for empty storage", () => {
    expect(loadGuestPreferences(memStorage())).toEqual(DEFAULT_PREFERENCES);
  });

  it("returns defaults for corrupt storage instead of throwing", () => {
    const s = memStorage();
    s.setItem(PREFERENCES_STORAGE_KEY, "{ this is not json");
    expect(loadGuestPreferences(s)).toEqual(DEFAULT_PREFERENCES);
  });

  it("normalizes an unknown stored theme back to system", () => {
    const s = memStorage();
    s.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ theme: "rainbow" }));
    expect(loadGuestPreferences(s).theme).toBe("system");
  });
});