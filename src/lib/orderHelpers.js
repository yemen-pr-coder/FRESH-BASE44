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
  needs_review: "يحتاج مراجعة",
  confirmed: "تأكيد الطلب",
  preparing: "قيد التجهيز",
  ready_for_delivery: "جاهز للتوصيل",
  out_for_delivery: "خرج للتوصيل",
  delivered: "تم التوصيل",
  failed_delivery: "تعذر التوصيل",
  returned: "مرتجع",
  cancelled: "ملغي",
};

const CORE_TIMELINE_STATUSES = [
  "placed",
  "confirmed",
  "preparing",
  "ready_for_delivery",
  "out_for_delivery",
  "delivered",
];

const EXCEPTION_STATUSES = new Set(["needs_review", "failed_delivery", "returned", "cancelled"]);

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
  if (EXCEPTION_STATUSES.has(status)) {
    return [
      {
        status: "placed",
        label: STATUS_LABELS.placed,
        done: true,
        at: createdAtIso || null,
      },
      {
        status,
        label: STATUS_LABELS[status] || status,
        done: true,
        at: null,
      },
    ];
  }
  const idx = CORE_TIMELINE_STATUSES.indexOf(status);
  return CORE_TIMELINE_STATUSES.map((s, i) => ({
    status: s,
    label: STATUS_LABELS[s] || s,
    done: idx >= i,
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
    codCollectedBy: order.codCollectedBy || null,
    codCollectedAt: order.codCollectedAt || null,
    returnInspectionStatus: order.returnInspectionStatus || null,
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
