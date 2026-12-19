// Pure, testable inventory + order-pricing logic shared by the placeOrder
// server function and unit tests. No DB access here — callers pass the
// authoritative product records they read server-side. Keeping this framework
// free means the same rules run in tests without a live database.

import { lineTotalHalalas, sumHalalas, formatSar } from "@/lib/money";
import { validateQuantity } from "@/lib/cartUtils";
import { resolveDeliveryFee, resolveMinimumOrder } from "@/lib/storeRules";

export const MOVEMENT_TYPES = {
  ORDER_DEDUCT: "order_deduct",
  ORDER_RESTORE: "order_restore",
  ADMIN_ADJUST: "admin_adjust",
};

// Validate cart items against authoritative product records and recompute
// prices server-side (browser-supplied prices/line totals are never trusted).
// productsById: { [productId]: productRecord } where each record carries
// id, name, active, step, unitLabel, priceHalalas, stock.
// Returns { errors, valid, pricedItems }.
export function validateAndPriceItems(items, productsById) {
  const errors = {};
  if (!Array.isArray(items) || items.length === 0) {
    return { errors: { items: "السلة فارغة" }, valid: false, pricedItems: [] };
  }
  const pricedItems = [];
  for (const it of items) {
    const pid = it?.productId;
    const product = pid ? productsById[pid] : null;
    if (!product) {
      errors.items = "منتج غير موجود في الكتالوج";
      break;
    }
    if (!product.active) {
      errors.items = `المنتج "${product.name}" غير متاح حالياً`;
      break;
    }
    const qty = Number(it?.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      errors.items = "كميات غير صحيحة";
      break;
    }
    const step = product.step ?? 1;
    const qCheck = validateQuantity(qty, step, step);
    if (!qCheck.valid) {
      errors.items = `كمية غير صحيحة لـ "${product.name}"`;
      break;
    }
    // Pre-check stock for a clear, early error. The authoritative guard
    // against overselling is the conditional atomic decrement in the server
    // function; this pre-check only improves the error message.
    if (Number.isFinite(product.stock) && product.stock < qty) {
      errors.items = `الكمية المطلوبة من "${product.name}" غير متوفرة`;
      break;
    }
    const lt = lineTotalHalalas(product.priceHalalas, qty);
    pricedItems.push({
      productId: product.id,
      name: product.name,
      unitLabel: product.unitLabel || "",
      quantity: qty,
      priceHalalas: product.priceHalalas,
      lineTotalHalalas: lt,
    });
  }
  return { errors, valid: Object.keys(errors).length === 0, pricedItems };
}

// Recompute order totals from server-priced items. The delivery fee is a flat
// config value (not product-derived); it is clamped to a non-negative integer.
export function computeTotals(pricedItems, deliveryFeeHalalas) {
  const subtotal = sumHalalas(pricedItems.map((p) => p.lineTotalHalalas));
  const fee = Math.max(0, Math.round(Number(deliveryFeeHalalas) || 0));
  return { subtotalHalalas: subtotal, deliveryFeeHalalas: fee, totalHalalas: subtotal + fee };
}

// The initial status of every order is assigned by the server. A client cannot
// choose it.
export const INITIAL_ORDER_STATUS = "placed";

/**
 * Authoritative order totals. The delivery fee and the minimum order are
 * resolved from `settings` (the saved StoreSettings record) — this function
 * takes no client-supplied money at all, so a tampered request cannot reach it.
 * Returns { subtotalHalalas, deliveryFeeHalalas, totalHalalas,
 *           minimumOrderHalalas, meetsMinimum, error }.
 */
export function computeOrderTotals(pricedItems, settings) {
  const subtotalHalalas = sumHalalas(pricedItems.map((p) => p.lineTotalHalalas));
  const minimumOrderHalalas = resolveMinimumOrder(settings);
  const deliveryFeeHalalas = resolveDeliveryFee(subtotalHalalas, settings);
  const totalHalalas = subtotalHalalas + deliveryFeeHalalas;
  const meetsMinimum = subtotalHalalas >= minimumOrderHalalas;
  return {
    subtotalHalalas,
    deliveryFeeHalalas,
    totalHalalas,
    minimumOrderHalalas,
    meetsMinimum,
    error: meetsMinimum
      ? null
      : `الحد الأدنى للطلب هو ${formatSar(minimumOrderHalalas)}. أضف منتجات بقيمة ${formatSar(
          minimumOrderHalalas - subtotalHalalas
        )} على الأقل لإتمام الطلب.`,
  };
}

/**
 * Build the Order entity payload. Status and every money field come from the
 * server; `input` supplies contact/address only, and any status or total it
 * carries is ignored by construction.
 */
export function buildOrderPayload({ pricedItems, totals, input = {}, code, timeline, customerId = null }) {
  return {
    code,
    customerId: customerId || null,
    status: INITIAL_ORDER_STATUS,
    items: pricedItems,
    subtotalHalalas: totals.subtotalHalalas,
    deliveryFeeHalalas: totals.deliveryFeeHalalas,
    totalHalalas: totals.totalHalalas,
    customerName: input.customerName || "",
    customerPhone: input.customerPhone || "",
    addressLabel: input.addressLabel || "",
    addressDetails: input.addressDetails || "",
    city: input.city || "",
    paymentMethodId: input.paymentMethodId || "cash",
    paymentStatus: "pending",
    idempotencyKey: input.idempotencyKey || null,
    stockDeducted: true,
    timeline,
    notes: input.notes ? String(input.notes).trim().slice(0, 500) : "",
  };
}

// Stock should only be restored for an order whose inventory was actually
// deducted. Orders created before this feature (stockDeducted undefined/null)
// are treated as NOT deducted and must never increase stock on cancellation.
export function canRestoreStock(order) {
  return order?.stockDeducted === true;
}

// Build a stock-movement record shape (no DB). The caller stamps the timestamp
// via the entity's built-in created_date and supplies the actor.
export function buildMovement({
  productId,
  orderId,
  type,
  quantityChange,
  stockBefore,
  stockAfter,
  reason,
  actor,
  idempotencyKey,
}) {
  return {
    productId,
    orderId: orderId || null,
    type,
    quantityChange,
    stockBefore: Number.isFinite(stockBefore) ? stockBefore : null,
    stockAfter: Number.isFinite(stockAfter) ? stockAfter : null,
    reason: reason || "",
    actor: actor || "system",
    idempotencyKey: idempotencyKey || null,
  };
}