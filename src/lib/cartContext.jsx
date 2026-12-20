import { createContext, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { lineTotalHalalas } from "@/lib/money";
import { computeSubtotal, computeDeliveryFee, computeTotal } from "@/lib/cartUtils";

const CartContext = createContext(null);
// v2: stores a product snapshot per line so the cart no longer depends on the
// demo catalog. The snapshot locks the price at add-time (standard cart behavior).
const STORAGE_KEY = "fresh_cart_v2";

function loadStoredCart() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function reducer(state, action) {
  switch (action.type) {
    case "hydrate":
      return Array.isArray(action.items) ? action.items : [];
    case "add": {
      const { product, quantity } = action;
      const existing = state.find((i) => i.productId === product.id);
      if (existing) {
        return state.map((i) =>
          i.productId === product.id ? { ...i, quantity: i.quantity + quantity } : i
        );
      }
      return [...state, { productId: product.id, quantity, product }];
    }
    case "setQty": {
      const { productId, quantity } = action;
      if (quantity <= 0) return state.filter((i) => i.productId !== productId);
      return state.map((i) => (i.productId === productId ? { ...i, quantity } : i));
    }
    case "remove":
      return state.filter((i) => i.productId !== action.productId);
    case "clear":
      return [];
    default:
      return state;
  }
}

export function CartProvider({ children }) {
  const [items, dispatch] = useReducer(reducer, []);
  const [hydrated, setHydrated] = useState(false);
  const skipPersistRef = useRef(true);

  useEffect(() => {
    skipPersistRef.current = true;
    dispatch({ type: "hydrate", items: loadStoredCart() });
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    if (skipPersistRef.current) {
      skipPersistRef.current = false;
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      /* ignore */
    }
  }, [items, hydrated]);

  const value = useMemo(() => {
    const lines = items
      .map((i) => {
        const product = i.product;
        if (!product) return null;
        return {
          ...i,
          product,
          lineTotalHalalas: lineTotalHalalas(product.priceHalalas, i.quantity),
        };
      })
      .filter(Boolean);

    const subtotalHalalas = computeSubtotal(lines);
    const deliveryFeeHalalas = computeDeliveryFee(subtotalHalalas, lines.length);
    const totalHalalas = computeTotal(subtotalHalalas, deliveryFeeHalalas);

    const add = (product, qty) => {
      if (!product || !product.active || product.stock <= 0) return;
      dispatch({ type: "add", product, quantity: qty ?? product.step });
    };
    const setQty = (productId, quantity) =>
      dispatch({ type: "setQty", productId, quantity });
    const remove = (productId) => dispatch({ type: "remove", productId });
    const clear = () => dispatch({ type: "clear" });

    return {
      items,
      lines,
      subtotalHalalas,
      deliveryFeeHalalas,
      totalHalalas,
      isFreeDelivery: lines.length > 0 && deliveryFeeHalalas === 0,
      itemCount: items.length,
      add,
      setQty,
      remove,
      clear,
    };
  }, [items]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within a CartProvider");
  return ctx;
}