// DEMO AUTH — local only, not connected to any backend.
// This simulates a signed-in customer for the Phase 1 experience. It does NOT
// verify credentials or contact a server. A future Django REST auth layer will
// replace this with secure token-based authentication.

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";

const DemoAuthContext = createContext(null);
const STORAGE_KEY = "fresh_demo_user_v1";

export function DemoAuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [hydrated, setHydrated] = useState(false);
  const skipPersistRef = useRef(true);

  useEffect(() => {
    skipPersistRef.current = true;
    try {
      setUser(JSON.parse(localStorage.getItem(STORAGE_KEY)) || null);
    } catch {
      setUser(null);
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    if (skipPersistRef.current) {
      skipPersistRef.current = false;
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
    } catch {
      /* ignore */
    }
  }, [user, hydrated]);

  const value = useMemo(
    () => ({
      user,
      isSignedIn: !!user,
      // Demo only: accepts any name/email without verification.
      signIn: (name, email) => setUser({ name, email, demo: true }),
      register: (name, email) => setUser({ name, email, demo: true }),
      signOut: () => setUser(null),
    }),
    [user]
  );

  return (
    <DemoAuthContext.Provider value={value}>{children}</DemoAuthContext.Provider>
  );
}

export function useDemoAuth() {
  const ctx = useContext(DemoAuthContext);
  if (!ctx) throw new Error("useDemoAuth must be used within a DemoAuthProvider");
  return ctx;
}