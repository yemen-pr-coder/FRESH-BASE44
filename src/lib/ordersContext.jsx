import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/lib/AuthContext";
import {
  getMyOrder,
  listMyOrders,
  trackCustomerOrder,
  trackGuestOrdersBatch,
} from "@/lib/server-fns";

const OrdersContext = createContext(null);
const TRACKED_REFS_KEY = "fresh_tracked_orders_v1";
const LEGACY_DEMO_KEY = "fresh_orders_v1";
const MAX_TRACKED_REFS = 15;

function loadTrackedRefs() {
  if (typeof window === "undefined") return [];
  try {
    // Clean up legacy demo order cache from older builds
    localStorage.removeItem(LEGACY_DEMO_KEY);
    const raw = localStorage.getItem(TRACKED_REFS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r) => r && typeof r.code === "string" && typeof r.phone === "string")
      .slice(0, MAX_TRACKED_REFS);
  } catch {
    return [];
  }
}

function saveTrackedRefs(refs) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(TRACKED_REFS_KEY, JSON.stringify(refs.slice(0, MAX_TRACKED_REFS)));
  } catch {
    /* ignore quota errors */
  }
}

export function OrdersProvider({ children }) {
  const { user, isAuthenticated, isLoadingAuth } = useAuth();
  const listMyOrdersFn = useServerFn(listMyOrders);
  const getMyOrderFn = useServerFn(getMyOrder);
  const trackOrderFn = useServerFn(trackCustomerOrder);
  const trackBatchFn = useServerFn(trackGuestOrdersBatch);

  const [orders, setOrders] = useState([]);
  const [trackedRefs, setTrackedRefs] = useState([]);
  const [hydrated, setHydrated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const lastFetchedAtRef = useRef(0);
  const inFlightRefreshRef = useRef(null);
  const skipPersistRef = useRef(true);

  useEffect(() => {
    skipPersistRef.current = true;
    setTrackedRefs(loadTrackedRefs());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    if (skipPersistRef.current) {
      skipPersistRef.current = false;
      return;
    }
    saveTrackedRefs(trackedRefs);
  }, [trackedRefs, hydrated]);

  // Reset cached order freshness when auth identity changes
  useEffect(() => {
    lastFetchedAtRef.current = 0;
  }, [isAuthenticated, user?.id]);

  const upsertOrderInState = useCallback((nextOrder) => {
    if (!nextOrder) return;
    setOrders((prev) => {
      const idx = prev.findIndex(
        (o) =>
          o.id === nextOrder.id ||
          (o.code && nextOrder.code && o.code.toUpperCase() === nextOrder.code.toUpperCase()),
      );
      if (idx === -1) return [nextOrder, ...prev];
      const copy = [...prev];
      copy[idx] = nextOrder;
      return copy;
    });
  }, []);

  const rememberTrackedRef = useCallback((code, phone) => {
    const cleanCode = String(code || "").trim().toUpperCase();
    const cleanPhone = String(phone || "").trim();
    if (!cleanCode || !cleanPhone) return;
    setTrackedRefs((prev) => {
      const filtered = prev.filter((r) => r.code.toUpperCase() !== cleanCode);
      return [{ code: cleanCode, phone: cleanPhone }, ...filtered].slice(0, MAX_TRACKED_REFS);
    });
  }, []);

  const rememberOrder = useCallback(
    (order) => {
      if (!order) return;
      upsertOrderInState(order);
      if (order.code && order.customerPhone) {
        rememberTrackedRef(order.code, order.customerPhone);
      }
    },
    [upsertOrderInState, rememberTrackedRef],
  );

  const refreshOrders = useCallback(async () => {
    if (!hydrated || isLoadingAuth) return [];
    if (inFlightRefreshRef.current) return inFlightRefreshRef.current;

    const task = (async () => {
      setLoading(true);
      setError("");
      try {
        if (isAuthenticated) {
          const serverOrders = await listMyOrdersFn();
          const safeList = Array.isArray(serverOrders) ? serverOrders : [];
          let combined = safeList;
          if (trackedRefs.length > 0) {
            const guestMatched = await trackBatchFn({ data: { refs: trackedRefs } }).catch(() => []);
            if (Array.isArray(guestMatched) && guestMatched.length > 0) {
              const seenCodes = new Set(combined.map((o) => String(o.code || "").toUpperCase()));
              for (const g of guestMatched) {
                const codeKey = String(g.code || "").toUpperCase();
                if (!seenCodes.has(codeKey)) {
                  combined = [...combined, g];
                  seenCodes.add(codeKey);
                }
              }
            }
          }
          setOrders(combined);
          lastFetchedAtRef.current = Date.now();
          return combined;
        }

        if (trackedRefs.length === 0) {
          setOrders([]);
          lastFetchedAtRef.current = Date.now();
          return [];
        }

        const fetched = await trackBatchFn({ data: { refs: trackedRefs } });
        const safeList = Array.isArray(fetched) ? fetched : [];
        setOrders(safeList);
        lastFetchedAtRef.current = Date.now();
        return safeList;
      } catch (err) {
        setError(err?.message || "تعذر تحديث الطلبات من الخادم");
        return [];
      } finally {
        setLoading(false);
        inFlightRefreshRef.current = null;
      }
    })();

    inFlightRefreshRef.current = task;
    return task;
  }, [hydrated, isLoadingAuth, isAuthenticated, listMyOrdersFn, trackBatchFn, trackedRefs]);

  const ensureOrdersLoaded = useCallback(
    async (maxAgeMs = 30_000) => {
      if (!hydrated || isLoadingAuth) return orders;
      if (lastFetchedAtRef.current > 0 && Date.now() - lastFetchedAtRef.current < maxAgeMs) {
        return orders;
      }
      return refreshOrders();
    },
    [hydrated, isLoadingAuth, orders, refreshOrders],
  );

  const lookupGuestOrder = useCallback(
    async (code, phone) => {
      const found = await trackOrderFn({ data: { code, phone } });
      if (found) {
        rememberOrder(found);
      }
      return found || null;
    },
    [trackOrderFn, rememberOrder],
  );

  const fetchOrderDetail = useCallback(
    async (idOrCode) => {
      const clean = String(idOrCode || "").trim();
      if (!clean) return null;

      if (isAuthenticated) {
        try {
          const mine = await getMyOrderFn({ data: { id: clean } });
          if (mine) {
            upsertOrderInState(mine);
            return mine;
          }
        } catch {
          /* continue to tracked guest lookup fallback */
        }
      }

      const upper = clean.toUpperCase();
      const matchedRef = trackedRefs.find((r) => r.code.toUpperCase() === upper);
      if (matchedRef) {
        const guestOrder = await trackOrderFn({
          data: { code: matchedRef.code, phone: matchedRef.phone },
        });
        if (guestOrder) {
          upsertOrderInState(guestOrder);
          return guestOrder;
        }
      }

      return null;
    },
    [isAuthenticated, getMyOrderFn, trackedRefs, trackOrderFn, upsertOrderInState],
  );

  const getById = useCallback(
    (idOrCode) => {
      const clean = String(idOrCode || "").trim();
      if (!clean) return undefined;
      const upper = clean.toUpperCase();
      return orders.find(
        (o) => o.id === clean || String(o.code || "").toUpperCase() === upper,
      );
    },
    [orders],
  );

  const value = useMemo(
    () => ({
      orders,
      loading,
      error,
      trackedRefs,
      getById,
      rememberOrder,
      refreshOrders,
      ensureOrdersLoaded,
      lookupGuestOrder,
      fetchOrderDetail,
    }),
    [
      orders,
      loading,
      error,
      trackedRefs,
      getById,
      rememberOrder,
      refreshOrders,
      ensureOrdersLoaded,
      lookupGuestOrder,
      fetchOrderDetail,
    ],
  );

  return <OrdersContext.Provider value={value}>{children}</OrdersContext.Provider>;
}

export function useOrders() {
  const ctx = useContext(OrdersContext);
  if (!ctx) throw new Error("useOrders must be used within an OrdersProvider");
  return ctx;
}