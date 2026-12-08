// Store-level order rules that MUST be resolved on the server: the delivery fee
// and the minimum order both come from the saved StoreSettings — never from the
// browser. Pure and framework-free so the same rule is unit-tested and reused by
// the cart's local *estimate* (display only; the server recomputes at order time).

import { DEFAULT_STORE_SETTINGS } from "@/lib/adminValidation";

function withDefaults(settings) {
  return { ...DEFAULT_STORE_SETTINGS, ...(settings || {}) };
}

// Non-negative integer halalas, or 0 when the stored value is unusable.
function toHalalas(value) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Delivery fee for a subtotal, resolved ONLY from store settings.
 * A threshold of 0 disables the free-delivery tier.
 * This function accepts no client-supplied fee, so a tampered value cannot
 * reach it by construction.
 */
export function resolveDeliveryFee(subtotalHalalas, settings) {
  const s = withDefaults(settings);
  const fee = toHalalas(s.deliveryFeeHalalas);
  const threshold = toHalalas(s.freeDeliveryOverHalalas);
  const subtotal = Number.isFinite(subtotalHalalas) ? subtotalHalalas : 0;
  if (threshold > 0 && subtotal >= threshold) return 0;
  return fee;
}

/** Minimum order value in halalas. 0 means "no minimum". */
export function resolveMinimumOrder(settings) {
  return toHalalas(withDefaults(settings).minOrderHalalas);
}