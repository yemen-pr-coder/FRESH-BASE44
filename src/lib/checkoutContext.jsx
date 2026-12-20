import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";

const CheckoutContext = createContext(null);
const STORAGE_KEY = "fresh_guest_checkout_v1";

export const DELIVERY_SLOTS = [
  { id: "morning", label: "الفترة الصباحية (9 ص – 1 م)" },
  { id: "evening", label: "الفترة المسائية (4 م – 10 م)" },
];

const DEFAULT_GUEST_ADDRESS = {
  id: "guest",
  label: "عنوان التوصيل",
  recipientName: "",
  phone: "",
  city: "الرياض",
  district: "",
  details: "",
  deliverySlot: "evening",
};

export function CheckoutProvider({ children }) {
  const [guestAddress, setGuestAddressState] = useState(DEFAULT_GUEST_ADDRESS);
  const [paymentMethodId, setPaymentMethodId] = useState("cash");
  const [hydrated, setHydrated] = useState(false);
  const skipPersistRef = useRef(true);

  useEffect(() => {
    skipPersistRef.current = true;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          setGuestAddressState((prev) => ({ ...prev, ...parsed }));
        }
      }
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
      localStorage.setItem(STORAGE_KEY, JSON.stringify(guestAddress));
    } catch {
      /* ignore */
    }
  }, [guestAddress, hydrated]);

  const setGuestAddress = (patch) => {
    setGuestAddressState((prev) => ({
      ...prev,
      ...(typeof patch === "function" ? patch(prev) : patch),
    }));
  };

  const isAddressComplete = Boolean(
    guestAddress.recipientName?.trim().length >= 2 &&
      /^05\d{8}$/.test((guestAddress.phone || "").trim()) &&
      guestAddress.city?.trim() &&
      guestAddress.details?.trim().length >= 5,
  );

  const value = useMemo(
    () => ({
      addressId: guestAddress.id,
      setAddressId: () => {},
      guestAddress,
      setGuestAddress,
      isAddressComplete,
      paymentMethodId,
      setPaymentMethodId,
      address: isAddressComplete
        ? {
            id: "guest",
            label: guestAddress.label || guestAddress.recipientName,
            recipientName: guestAddress.recipientName.trim(),
            phone: guestAddress.phone.trim(),
            city: guestAddress.city.trim(),
            district: guestAddress.district?.trim() || "",
            details: guestAddress.district?.trim()
              ? `حي ${guestAddress.district.trim()} — ${guestAddress.details.trim()}`
              : guestAddress.details.trim(),
            deliverySlot: guestAddress.deliverySlot || "evening",
          }
        : null,
    }),
    [guestAddress, isAddressComplete, paymentMethodId],
  );

  return <CheckoutContext.Provider value={value}>{children}</CheckoutContext.Provider>;
}

export function useCheckout() {
  const ctx = useContext(CheckoutContext);
  if (!ctx) throw new Error("useCheckout must be used within a CheckoutProvider");
  return ctx;
}