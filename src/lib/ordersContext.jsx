import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { DEMO_ORDERS } from "@/lib/demoData";

const OrdersContext = createContext(null);
const STORAGE_KEY = "fresh_orders_v1";

function seed() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* ignore */
  }
  return DEMO_ORDERS;
}

export function OrdersProvider({ children }) {
  const [orders, setOrders] = useState(DEMO_ORDERS);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setOrders(seed());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(orders));
    } catch {
      /* ignore */
    }
  }, [orders, hydrated]);

  const value = useMemo(
    () => ({
      orders,
      getById: (id) => orders.find((o) => o.id === id),
      // DEMO ONLY: stores a local demo order. Does NOT submit to a server.
      addDemoOrder: (order) => setOrders((prev) => [order, ...prev]),
    }),
    [orders]
  );

  return <OrdersContext.Provider value={value}>{children}</OrdersContext.Provider>;
}

export function useOrders() {
  const ctx = useContext(OrdersContext);
  if (!ctx) throw new Error("useOrders must be used within an OrdersProvider");
  return ctx;
}