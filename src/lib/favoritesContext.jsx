import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";

const FavoritesContext = createContext(null);
const STORAGE_KEY = "fresh_favorites_v1";

export function FavoritesProvider({ children }) {
  const [ids, setIds] = useState(() => new Set());
  const [hydrated, setHydrated] = useState(false);
  const skipPersistRef = useRef(true);

  useEffect(() => {
    skipPersistRef.current = true;
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
      if (Array.isArray(stored)) setIds(new Set(stored));
    } catch {
      /* ignore */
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
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...ids]));
    } catch {
      /* ignore */
    }
  }, [ids, hydrated]);

  const value = useMemo(
    () => ({
      isFav: (id) => ids.has(id),
      toggleFav: (id) =>
        setIds((prev) => {
          const next = new Set(prev);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        }),
      favIds: [...ids],
      count: ids.size,
    }),
    [ids]
  );

  return (
    <FavoritesContext.Provider value={value}>
      {children}
    </FavoritesContext.Provider>
  );
}

export function useFavorites() {
  const ctx = useContext(FavoritesContext);
  if (!ctx) throw new Error("useFavorites must be used within a FavoritesProvider");
  return ctx;
}