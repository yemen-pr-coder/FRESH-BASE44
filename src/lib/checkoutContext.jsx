import { createContext, useContext, useMemo, useState } from "react";
import { DEMO_ADDRESSES } from "@/lib/demoData";

const CheckoutContext = createContext(null);

export function CheckoutProvider({ children }) {
  const [addressId, setAddressId] = useState(DEMO_ADDRESSES[0]?.id);
  const [paymentMethodId, setPaymentMethodId] = useState("cash");

  const value = useMemo(
    () => ({
      addressId,
      setAddressId,
      paymentMethodId,
      setPaymentMethodId,
      address: DEMO_ADDRESSES.find((a) => a.id === addressId),
    }),
    [addressId, paymentMethodId]
  );

  return <CheckoutContext.Provider value={value}>{children}</CheckoutContext.Provider>;
}

export function useCheckout() {
  const ctx = useContext(CheckoutContext);
  if (!ctx) throw new Error("useCheckout must be used within a CheckoutProvider");
  return ctx;
}