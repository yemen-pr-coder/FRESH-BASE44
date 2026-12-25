// Pure validation + state-transition helpers for the admin workspace.
// Unit-tested in src/lib/__tests__/adminValidation.test.js. Kept framework-free
// so the same rules run on the client (form feedback) and the server (trust boundary).

import { hasPermission, PERMISSIONS } from "@/lib/rbac";

export const PRODUCT_UNITS = ["kg", "piece", "bundle", "box"];
export const ORDER_STATUSES = [
  "placed",
  "needs_review",
  "confirmed",
  "preparing",
  "ready_for_delivery",
  "out_for_delivery",
  "delivered",
  "failed_delivery",
  "returned",
  "cancelled",
];

// Allowed forward/exception status transitions. `placed` moves to `confirmed`,
// `needs_review`, or `cancelled`. Terminal states (`delivered`, `returned`, `cancelled`)
// allow no outgoing transitions.
const TRANSITIONS = {
  placed: ["confirmed", "needs_review", "cancelled"],
  needs_review: ["confirmed", "preparing", "cancelled"],
  confirmed: ["preparing", "needs_review", "cancelled"],
  preparing: ["ready_for_delivery", "out_for_delivery", "needs_review", "cancelled"],
  ready_for_delivery: ["out_for_delivery", "failed_delivery", "cancelled"],
  out_for_delivery: ["delivered", "failed_delivery", "returned", "cancelled"],
  failed_delivery: ["out_for_delivery", "returned", "cancelled"],
  delivered: [],
  returned: [],
  cancelled: [],
};

export function isValidStatusTransition(from, to) {
  if (!ORDER_STATUSES.includes(from) || !ORDER_STATUSES.includes(to)) return false;
  return (TRANSITIONS[from] || []).includes(to);
}

export function isTerminalStatus(status) {
  return status === "delivered" || status === "cancelled" || status === "returned";
}

export const RETURN_INSPECTION_STATUSES = [
  "inspection_pending",
  "restock_approved",
  "damaged",
];

export const RETURN_INSPECTION_LABELS = {
  inspection_pending: "بانتظار فحص الجودة",
  restock_approved: "تم اعتماد الإرجاع للمخزون",
  damaged: "تالف / مستبعد",
};

export function canApproveReturnRestock(order) {
  return Boolean(
    order &&
      order.status === "returned" &&
      order.returnInspectionStatus === "inspection_pending" &&
      order.stockDeducted === true,
  );
}

// Validate a product payload. Returns { errors, valid }.
export function validateProduct(input) {
  const errors = {};
  const name = (input?.name ?? "").toString().trim();
  if (!name) errors.name = "الاسم مطلوب";
  else if (name.length > 80) errors.name = "الاسم طويل جداً";

  const categoryId = (input?.categoryId ?? "").toString().trim();
  if (!categoryId) errors.categoryId = "الفئة مطلوبة";

  const price = Number(input?.priceHalalas);
  if (!Number.isFinite(price)) errors.priceHalalas = "السعر مطلوب";
  else if (!Number.isInteger(price)) errors.priceHalalas = "السعر يجب أن يكون بالهللة (رقم صحيح)";
  else if (price <= 0) errors.priceHalalas = "السعر يجب أن يكون أكبر من صفر";

  const stock = Number(input?.stock);
  if (!Number.isFinite(stock)) errors.stock = "المخزون مطلوب";
  else if (stock < 0) errors.stock = "المخزون لا يمكن أن يكون سالباً";

  const unit = input?.unit;
  if (!PRODUCT_UNITS.includes(unit)) errors.unit = "الوحدة غير صحيحة";

  const step = Number(input?.step);
  if (!Number.isFinite(step) || step <= 0) errors.step = "الخطوة يجب أن تكون أكبر من صفر";
  else if (unit === "kg" && step !== 0.5 && step !== 1) errors.step = "خطوة الكيلو يجب أن تكون 0.5 أو 1";
  else if (unit !== "kg" && step !== 1) errors.step = "خطوة الوحدة يجب أن تكون 1";

  if (input?.expiryDate && isNaN(new Date(input.expiryDate).getTime())) {
    errors.expiryDate = "تاريخ الانتهاء غير صحيح";
  }

  return { errors, valid: Object.keys(errors).length === 0 };
}

// Validate a promotion payload. Returns { errors, valid }.
export function validatePromotion(input) {
  const errors = {};
  const title = (input?.title ?? "").toString().trim();
  if (!title) errors.title = "العنوان مطلوب";

  const discount = Number(input?.discountPercent);
  if (input?.discountPercent !== undefined && input?.discountPercent !== "") {
    if (!Number.isFinite(discount)) errors.discountPercent = "نسبة الخصم غير صحيحة";
    else if (discount < 0 || discount > 100) errors.discountPercent = "نسبة الخصم يجب أن تكون بين 0 و 100";
  }

  const start = input?.startDate;
  const end = input?.endDate;
  if (start && end && new Date(start) > new Date(end)) {
    errors.endDate = "تاريخ النهاية يجب أن يكون بعد تاريخ البداية";
  }

  return { errors, valid: Object.keys(errors).length === 0 };
}

// Validate an order before persistence. Returns { errors, valid }.
export function validateOrder(input) {
  const errors = {};
  const items = Array.isArray(input?.items) ? input.items : [];
  if (items.length === 0) errors.items = "السلة فارغة";
  for (const it of items) {
    if (!Number.isFinite(Number(it?.quantity)) || Number(it.quantity) <= 0) {
      errors.items = "كميات غير صحيحة";
      break;
    }
    if (!Number.isFinite(Number(it?.lineTotalHalalas)) || Number(it.lineTotalHalalas) < 0) {
      errors.items = "أسعار غير صحيحة";
      break;
    }
  }
  const total = Number(input?.totalHalalas);
  if (!Number.isFinite(total) || total < 0) errors.totalHalalas = "الإجمالي غير صحيح";
  return { errors, valid: Object.keys(errors).length === 0 };
}

// ---------------------------------------------------------------------------
// Store settings (global store configuration; admin-only writes)
// ---------------------------------------------------------------------------

export const DEFAULT_STORE_SETTINGS = {
  storeName: "FRESH",
  logo: "",
  phone: "920000000",
  email: "care@fresh.sa",
  addressLine: "الرياض، المملكة العربية السعودية",
  openingHours: "٨ص – ١٢م يومياً",
  isOpen: true,
  vatRate: 0.15,
  minOrderHalalas: 2000,
  deliveryFeeHalalas: 1500,
  freeDeliveryOverHalalas: 10000,
};

// The client-side authorisation helper for the store section of the Settings
// Center. This is UX only — the real boundary is the requirePermission middleware.
export function canManageStoreSettings(user) {
  return hasPermission(user, PERMISSIONS.SETTINGS_EDIT);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Validate a store-settings payload (halalas). Returns { errors, valid }.
export function validateStoreSettings(input) {
  const errors = {};

  const name = (input?.storeName ?? "").toString().trim();
  if (!name) errors.storeName = "اسم المتجر مطلوب";
  else if (name.length > 60) errors.storeName = "اسم المتجر طويل جداً";

  const email = (input?.email ?? "").toString().trim();
  if (email && !EMAIL_RE.test(email)) errors.email = "البريد الإلكتروني غير صحيح";

  const phone = (input?.phone ?? "").toString().trim();
  if (phone.length > 40) errors.phone = "رقم الهاتف طويل جداً";

  if ((input?.addressLine ?? "").toString().length > 200) errors.addressLine = "العنوان طويل جداً";
  if ((input?.openingHours ?? "").toString().length > 120) errors.openingHours = "ساعات العمل طويلة جداً";
  if ((input?.logo ?? "").toString().length > 500) errors.logo = "رابط الشعار طويل جداً";

  if (input?.vatRate !== undefined) {
    const vat = Number(input.vatRate);
    if (!Number.isFinite(vat) || vat < 0 || vat > 1) {
      errors.vatRate = "نسبة الضريبة يجب أن تكون بين 0٪ و 100٪";
    }
  }

  for (const [key, label] of [
    ["minOrderHalalas", "الحد الأدنى للطلب"],
    ["deliveryFeeHalalas", "رسوم التوصيل"],
  ]) {
    const value = Number(input?.[key]);
    if (!Number.isFinite(value)) errors[key] = `${label} مطلوب`;
    else if (!Number.isInteger(value)) errors[key] = `${label} يجب أن يكون بالهللة (رقم صحيح)`;
    else if (value < 0) errors[key] = `${label} لا يمكن أن يكون سالباً`;
    else if (value > 1000000) errors[key] = `${label} كبير جداً`;
  }

  if (input?.freeDeliveryOverHalalas !== undefined) {
    const threshold = Number(input.freeDeliveryOverHalalas);
    if (!Number.isInteger(threshold) || threshold < 0 || threshold > 1000000) {
      errors.freeDeliveryOverHalalas = "حد التوصيل المجاني غير صحيح";
    }
  }

  return { errors, valid: Object.keys(errors).length === 0 };
}