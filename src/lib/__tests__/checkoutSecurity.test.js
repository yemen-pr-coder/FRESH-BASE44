import { describe, it, expect } from "vitest";
import {
  validateAndPriceItems,
  computeOrderTotals,
  buildOrderPayload,
  INITIAL_ORDER_STATUS,
} from "@/lib/inventory";
import { resolveDeliveryFee, resolveMinimumOrder } from "@/lib/storeRules";

// Store settings as an admin would have saved them.
const settings = {
  deliveryFeeHalalas: 1500,
  freeDeliveryOverHalalas: 10000,
  minOrderHalalas: 2000,
};

const product = (over = {}) => ({
  id: "p1",
  name: "تفاح",
  active: true,
  step: 1,
  unit: "piece",
  unitLabel: "حبة",
  priceHalalas: 1000,
  stock: 10,
  ...over,
});

// A priced line exactly as validateAndPriceItems produces it (server prices).
const priced = (qty = 1, price = 1000) => [
  {
    productId: "p1",
    name: "تفاح",
    unitLabel: "حبة",
    quantity: qty,
    priceHalalas: price,
    lineTotalHalalas: price * qty,
  },
];

describe("security 1/2/3 — delivery fee cannot come from the client", () => {
  it("applies the configured fee when a client sends zero", () => {
    const t = computeOrderTotals(priced(5), settings); // subtotal 5000
    expect(t.deliveryFeeHalalas).toBe(1500);
    expect(t.totalHalalas).toBe(6500);
  });

  it("takes no parameter for a client fee (signature is items + settings only)", () => {
    expect(computeOrderTotals.length).toBe(2);
  });

  it("ignores any extra client-supplied fee passed as a third argument", () => {
    const tampered = computeOrderTotals(priced(5), settings, { deliveryFeeHalalas: 1 });
    expect(tampered.deliveryFeeHalalas).toBe(1500);
    expect(tampered.totalHalalas).toBe(6500);
  });

  it("clamps a malformed configured fee to zero rather than trusting it", () => {
    expect(resolveDeliveryFee(5000, { deliveryFeeHalalas: -100 })).toBe(0);
    expect(resolveDeliveryFee(5000, { deliveryFeeHalalas: "abc" })).toBe(0);
    expect(resolveDeliveryFee(5000, { deliveryFeeHalalas: 12.7 })).toBe(13);
  });

  it("applies free delivery only at the configured threshold", () => {
    expect(computeOrderTotals(priced(9), settings).deliveryFeeHalalas).toBe(1500); // 9000
    expect(computeOrderTotals(priced(10), settings).deliveryFeeHalalas).toBe(0); // 10000
  });
});

describe("security 4 — a fake client total has no effect", () => {
  it("computes the total from server prices + configured fee", () => {
    const t = computeOrderTotals(priced(5), settings, { totalHalalas: 1, subtotalHalalas: 1 });
    expect(t.subtotalHalalas).toBe(5000);
    expect(t.totalHalalas).toBe(6500);
  });
});

describe("security 5 — minimum order is enforced", () => {
  it("rejects a subtotal below the minimum with a clear message", () => {
    const t = computeOrderTotals(priced(1), settings); // 1000 < 2000
    expect(t.meetsMinimum).toBe(false);
    expect(t.error).toContain("الحد الأدنى");
    expect(t.error).toContain("20.00");
  });

  it("accepts exactly the minimum", () => {
    const t = computeOrderTotals(priced(2), settings); // 2000
    expect(t.meetsMinimum).toBe(true);
    expect(t.error).toBeNull();
  });

  it("applies no minimum when the configured minimum is zero", () => {
    const t = computeOrderTotals(priced(1), { ...settings, minOrderHalalas: 0 });
    expect(t.meetsMinimum).toBe(true);
  });

  it("compares the minimum against the subtotal, not the delivered total", () => {
    const t = computeOrderTotals(priced(1), { ...settings, minOrderHalalas: 2000 });
    expect(t.totalHalalas).toBe(2500); // 1000 + 1500 fee
    expect(t.meetsMinimum).toBe(false);
  });
});

describe("security 6 — the client cannot choose the order status", () => {
  it("assigns the server status and discards a client-supplied one", () => {
    const totals = computeOrderTotals(priced(2), settings);
    const payload = buildOrderPayload({
      pricedItems: priced(2),
      totals,
      input: { status: "delivered", totalHalalas: 1, stockDeducted: false },
      code: "FRESH-1000",
      timeline: [],
    });
    expect(INITIAL_ORDER_STATUS).toBe("placed");
    expect(payload.status).toBe("placed");
    expect(payload.totalHalalas).toBe(totals.totalHalalas);
    expect(payload.stockDeducted).toBe(true);
  });
});

describe("security 7/8 — inactive products and over-stock are rejected", () => {
  it("rejects an inactive product", () => {
    const { valid, errors } = validateAndPriceItems(
      [{ productId: "p1", quantity: 1 }],
      { p1: product({ active: false }) }
    );
    expect(valid).toBe(false);
    expect(errors.items).toContain("غير متاح");
  });

  it("rejects a quantity above available stock", () => {
    const { valid, errors } = validateAndPriceItems(
      [{ productId: "p1", quantity: 11 }],
      { p1: product({ stock: 10 }) }
    );
    expect(valid).toBe(false);
    expect(errors.items).toContain("غير متوفرة");
  });

  it("rejects a missing product", () => {
    const { valid } = validateAndPriceItems([{ productId: "ghost", quantity: 1 }], {});
    expect(valid).toBe(false);
  });
});

describe("security 11 — the legitimate server payload satisfies the entity contract", () => {
  it("always includes the required Order fields, with server money", () => {
    const totals = computeOrderTotals(priced(2), settings);
    const payload = buildOrderPayload({
      pricedItems: priced(2),
      totals,
      input: { customerName: "عميل", city: "الرياض" },
      code: "FRESH-1234",
      timeline: [{ status: "placed", label: "تم الطلب", done: true, at: null }],
    });
    expect(payload.status).toBe("placed"); // required
    expect(Number.isFinite(payload.totalHalalas)).toBe(true); // required
    expect(payload.totalHalalas).toBe(3500); // 2000 subtotal + 1500 fee
    expect(payload.subtotalHalalas).toBe(2000);
    expect(payload.deliveryFeeHalalas).toBe(1500);
    expect(Array.isArray(payload.items)).toBe(true);
    expect(payload.stockDeducted).toBe(true);
    expect(payload.customerName).toBe("عميل");
  });
});

describe("settings fallback — no saved settings still yields documented defaults", () => {
  it("falls back to the default fee and minimum", () => {
    expect(resolveMinimumOrder(null)).toBe(2000);
    expect(resolveDeliveryFee(5000, null)).toBe(1500);
    expect(computeOrderTotals(priced(2), null).meetsMinimum).toBe(true);
  });
});