import { ORDER_STATUSES } from "@/lib/adminValidation";

const ARABIC_DIGITS_MAP = {
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
};

const STATUS_LABELS = {
  placed: "تم الطلب",
  confirmed: "تأكيد الطلب",
  preparing: "قيد التجهيز",
  out_for_delivery: "خرج للتوصيل",
  delivered: "تم التوصيل",
  cancelled: "ملغي",
};

export function normalizeSaudiPhone(raw) {
  let digits = String(raw || "")
    .replace(/[٠-٩]/g, (d) => ARABIC_DIGITS_MAP[d] ?? d)
    .replace(/[^\d]/g, "");
  if (digits.startsWith("00966") && digits.length === 14) {
    digits = `0${digits.slice(5)}`;
  } else if (digits.startsWith("966") && digits.length === 12) {
    digits = `0${digits.slice(3)}`;
  } else if (digits.startsWith("5") && digits.length === 9) {
    digits = `0${digits}`;
  }
  return digits;
}

export function buildFallbackTimeline(status, createdAtIso) {
  const idx = ORDER_STATUSES.indexOf(status);
  return ORDER_STATUSES.filter((s) => s !== "cancelled" || status === "cancelled").map((s, i) => ({
    status: s,
    label: STATUS_LABELS[s] || s,
    done: status === "cancelled" ? s === "cancelled" || s === "placed" : idx >= i,
    at: s === "placed" ? createdAtIso || null : null,
  }));
}

export function toCustomerOrderView(order) {
  if (!order) return null;
  const createdAtIso = order.created_date || new Date().toISOString();
  const status = order.status || "placed";
  return {
    id: order.id,
    code: order.code || `FRESH-${String(order.id || "").slice(0, 6).toUpperCase()}`,
    status,
    items: Array.isArray(order.items) ? order.items : [],
    subtotalHalalas: Number(order.subtotalHalalas) || 0,
    deliveryFeeHalalas: Number(order.deliveryFeeHalalas) || 0,
    taxAmountHalalas: Number(order.taxAmountHalalas) || 0,
    totalHalalas: Number(order.totalHalalas) || 0,
    customerName: order.customerName || "",
    customerPhone: order.customerPhone || "",
    addressLabel: order.addressLabel || "",
    addressDetails: order.addressDetails || "",
    city: order.city || "الرياض",
    paymentMethodId: order.paymentMethodId || "cash",
    paymentStatus: order.paymentStatus || "pending",
    notes: order.notes || "",
    finalWeightKg: order.finalWeightKg ?? null,
    substitutionApproved: Boolean(order.substitutionApproved),
    substitutionNotes: order.substitutionNotes || "",
    created_date: createdAtIso,
    updated_date: order.updated_date || createdAtIso,
    timeline:
      Array.isArray(order.timeline) && order.timeline.length > 0
        ? order.timeline
        : buildFallbackTimeline(status, createdAtIso),
  };
}
