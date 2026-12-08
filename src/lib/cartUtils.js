// Pure, testable cart calculation logic. Imported by cartContext so the same
// code that runs in the UI is covered by unit tests.
import { DEFAULT_STORE_SETTINGS } from "@/lib/adminValidation";
import { resolveDeliveryFee } from "@/lib/storeRules";
import { sumHalalas } from "@/lib/money";

export function computeSubtotal(lines) {
  return sumHalalas(lines.map((l) => l.lineTotalHalalas));
}

// Local ESTIMATE only (the cart shows "أسعار تقديرية"). The same rule runs on
// the server against the saved settings, which is what the order is priced with.
export function computeDeliveryFee(subtotalHalalas, itemCount, settings = DEFAULT_STORE_SETTINGS) {
  if (itemCount === 0) return 0;
  return resolveDeliveryFee(subtotalHalalas, settings);
}

export function computeTotal(subtotalHalalas, deliveryFeeHalalas) {
  return subtotalHalalas + deliveryFeeHalalas;
}

export function validateQuantity(qty, step = 1, min = step) {
  if (qty < min) return { valid: false, reason: "الكمية أقل من الحد الأدنى" };
  if (step < 1) {
    const multiples = Math.round(qty / step);
    if (Math.abs(multiples * step - qty) > 1e-9)
      return { valid: false, reason: "كمية غير مضاعفة للخطوة" };
  } else if (!Number.isInteger(qty)) {
    return { valid: false, reason: "يجب أن تكون الكمية صحيحة" };
  }
  return { valid: true };
}

export function validateCheckout({ itemCount, addressId, paymentMethodId }) {
  const errors = {};
  if (itemCount === 0) errors.cart = "السلة فارغة";
  if (!addressId) errors.address = "يرجى اختيار عنوان التوصيل";
  if (!paymentMethodId) errors.payment = "يرجى اختيار طريقة الدفع";
  return { valid: Object.keys(errors).length === 0, errors };
}