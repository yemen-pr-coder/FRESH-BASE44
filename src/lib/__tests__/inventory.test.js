import { describe, it, expect } from "vitest";
import {
  validateAndPriceItems,
  computeTotals,
  canRestoreStock,
  buildMovement,
  MOVEMENT_TYPES,
} from "@/lib/inventory";

const product = (over = {}) => ({
  id: "p1",
  name: "تفاح",
  active: true,
  step: 0.5,
  unit: "kg",
  unitLabel: "كيلو",
  priceHalalas: 1200,
  stock: 10,
  ...over,
});

describe("validateAndPriceItems", () => {
  it("prices items from server product records, ignoring browser-supplied totals", () => {
    const items = [{ productId: "p1", quantity: 2, lineTotalHalalas: 9999 }];
    const { valid, pricedItems } = validateAndPriceItems(items, { p1: product() });
    expect(valid).toBe(true);
    expect(pricedItems[0].priceHalalas).toBe(1200);
    expect(pricedItems[0].lineTotalHalalas).toBe(2400); // 1200 * 2, not 9999
    expect(pricedItems[0].unitLabel).toBe("كيلو");
  });

  it("supports fractional kg quantities on a 0.5 step", () => {
    const { valid, pricedItems } = validateAndPriceItems(
      [{ productId: "p1", quantity: 0.5 }],
      { p1: product() }
    );
    expect(valid).toBe(true);
    expect(pricedItems[0].lineTotalHalalas).toBe(600);
  });

  it("rejects an unknown product", () => {
    const { valid, errors } = validateAndPriceItems([{ productId: "ghost", quantity: 1 }], {});
    expect(valid).toBe(false);
    expect(errors.items).toBeTruthy();
  });

  it("rejects an inactive product", () => {
    const { valid, errors } = validateAndPriceItems(
      [{ productId: "p1", quantity: 1 }],
      { p1: product({ active: false }) }
    );
    expect(valid).toBe(false);
    expect(errors.items).toContain("غير متاح");
  });

  it("rejects a non-positive quantity", () => {
    const { valid } = validateAndPriceItems([{ productId: "p1", quantity: 0 }], { p1: product() });
    expect(valid).toBe(false);
  });

  it("rejects a quantity that is not a multiple of the step", () => {
    const { valid } = validateAndPriceItems(
      [{ productId: "p1", quantity: 0.3 }],
      { p1: product({ step: 0.5 }) }
    );
    expect(valid).toBe(false);
  });

  it("pre-checks insufficient stock", () => {
    const { valid, errors } = validateAndPriceItems(
      [{ productId: "p1", quantity: 5 }],
      { p1: product({ stock: 2 }) }
    );
    expect(valid).toBe(false);
    expect(errors.items).toContain("غير متوفرة");
  });

  it("rejects an empty cart", () => {
    const { valid } = validateAndPriceItems([], {});
    expect(valid).toBe(false);
  });
});

describe("computeTotals", () => {
  it("sums server-priced line totals and clamps the delivery fee", () => {
    const priced = [
      { lineTotalHalalas: 600 },
      { lineTotalHalalas: 2400 },
    ];
    const t = computeTotals(priced, -5);
    expect(t.subtotalHalalas).toBe(3000);
    expect(t.deliveryFeeHalalas).toBe(0);
    expect(t.totalHalalas).toBe(3000);
  });

  it("adds a non-negative delivery fee to the subtotal", () => {
    const t = computeTotals([{ lineTotalHalalas: 1000 }], 1500);
    expect(t.totalHalalas).toBe(2500);
  });
});

describe("canRestoreStock (cancellation guard)", () => {
  it("allows restoration only when stock was actually deducted", () => {
    expect(canRestoreStock({ stockDeducted: true })).toBe(true);
  });

  it("blocks restoration for orders never deducted", () => {
    expect(canRestoreStock({ stockDeducted: false })).toBe(false);
  });

  it("blocks restoration for legacy orders with no flag", () => {
    expect(canRestoreStock({})).toBe(false);
    expect(canRestoreStock({ stockDeducted: undefined })).toBe(false);
    expect(canRestoreStock({ stockDeducted: null })).toBe(false);
  });
});

describe("buildMovement", () => {
  it("builds a deduct movement with a signed negative change", () => {
    const m = buildMovement({
      productId: "p1",
      type: MOVEMENT_TYPES.ORDER_DEDUCT,
      quantityChange: -2,
      stockBefore: 10,
      stockAfter: 8,
      reason: "طلب جديد",
      actor: "system",
    });
    expect(m.quantityChange).toBe(-2);
    expect(m.stockAfter).toBe(8);
    expect(m.actor).toBe("system");
    expect(m.orderId).toBeNull();
  });

  it("builds a restore movement referencing the order", () => {
    const m = buildMovement({
      productId: "p1",
      orderId: "o1",
      type: MOVEMENT_TYPES.ORDER_RESTORE,
      quantityChange: 2,
      stockBefore: 8,
      stockAfter: 10,
      reason: "إلغاء الطلب",
      actor: "admin-1",
    });
    expect(m.orderId).toBe("o1");
    expect(m.quantityChange).toBe(2);
  });
});