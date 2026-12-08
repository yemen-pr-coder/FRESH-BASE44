import { describe, it, expect } from "vitest";
import {
  validateProduct,
  validatePromotion,
  validateOrder,
  isValidStatusTransition,
  isTerminalStatus,
} from "../adminValidation";

describe("validateProduct", () => {
  const valid = {
    name: "تفاح",
    categoryId: "fruits",
    unit: "kg",
    unitLabel: "الكيلو",
    step: 0.5,
    priceHalalas: 895,
    stock: 10,
  };

  it("accepts a valid kg product with fractional step", () => {
    expect(validateProduct(valid).valid).toBe(true);
  });

  it("accepts a piece product with step 1", () => {
    expect(validateProduct({ ...valid, unit: "piece", step: 1, unitLabel: "الحبة" }).valid).toBe(true);
  });

  it("rejects missing name", () => {
    expect(validateProduct({ ...valid, name: "" }).errors.name).toBeTruthy();
  });

  it("rejects non-positive price", () => {
    expect(validateProduct({ ...valid, priceHalalas: 0 }).errors.priceHalalas).toBeTruthy();
    expect(validateProduct({ ...valid, priceHalalas: -5 }).errors.priceHalalas).toBeTruthy();
  });

  it("rejects non-integer price (fractional halalas)", () => {
    expect(validateProduct({ ...valid, priceHalalas: 895.5 }).errors.priceHalalas).toBeTruthy();
  });

  it("rejects negative stock", () => {
    expect(validateProduct({ ...valid, stock: -1 }).errors.stock).toBeTruthy();
  });

  it("rejects invalid unit", () => {
    expect(validateProduct({ ...valid, unit: "liter" }).errors.unit).toBeTruthy();
  });

  it("rejects kg step that is not 0.5 or 1", () => {
    expect(validateProduct({ ...valid, step: 0.25 }).errors.step).toBeTruthy();
  });

  it("rejects non-kg step that is not 1", () => {
    expect(validateProduct({ ...valid, unit: "piece", step: 0.5 }).errors.step).toBeTruthy();
  });
});

describe("validatePromotion", () => {
  it("accepts a valid promotion", () => {
    expect(validatePromotion({ title: "عرض", discountPercent: 20, startDate: "2026-01-01", endDate: "2026-01-31" }).valid).toBe(true);
  });

  it("rejects missing title", () => {
    expect(validatePromotion({ title: "" }).errors.title).toBeTruthy();
  });

  it("rejects discount over 100", () => {
    expect(validatePromotion({ title: "x", discountPercent: 150 }).errors.discountPercent).toBeTruthy();
  });

  it("rejects negative discount", () => {
    expect(validatePromotion({ title: "x", discountPercent: -5 }).errors.discountPercent).toBeTruthy();
  });

  it("rejects end date before start date", () => {
    expect(validatePromotion({ title: "x", startDate: "2026-02-01", endDate: "2026-01-01" }).errors.endDate).toBeTruthy();
  });
});

describe("validateOrder", () => {
  it("rejects empty items", () => {
    expect(validateOrder({ items: [], totalHalalas: 0 }).errors.items).toBeTruthy();
  });

  it("rejects non-positive quantity", () => {
    expect(validateOrder({ items: [{ productId: "p", name: "n", quantity: 0, lineTotalHalalas: 10 }], totalHalalas: 10 }).errors.items).toBeTruthy();
  });

  it("rejects negative total", () => {
    expect(validateOrder({ items: [{ productId: "p", name: "n", quantity: 1, lineTotalHalalas: 10 }], totalHalalas: -5 }).errors.totalHalalas).toBeTruthy();
  });

  it("accepts a valid order", () => {
    expect(validateOrder({ items: [{ productId: "p", name: "n", quantity: 2, lineTotalHalalas: 1790 }], totalHalalas: 1790 }).valid).toBe(true);
  });
});

describe("order status transitions", () => {
  it("allows placed -> confirmed", () => {
    expect(isValidStatusTransition("placed", "confirmed")).toBe(true);
  });

  it("allows confirmed -> cancelled", () => {
    expect(isValidStatusTransition("confirmed", "cancelled")).toBe(true);
  });

  it("disallows placed -> delivered (skipping steps)", () => {
    expect(isValidStatusTransition("placed", "delivered")).toBe(false);
  });

  it("disallows backwards transition", () => {
    expect(isValidStatusTransition("preparing", "placed")).toBe(false);
  });

  it("marks delivered and cancelled as terminal", () => {
    expect(isTerminalStatus("delivered")).toBe(true);
    expect(isTerminalStatus("cancelled")).toBe(true);
    expect(isTerminalStatus("placed")).toBe(false);
  });

  it("disallows transition out of terminal status", () => {
    expect(isValidStatusTransition("delivered", "cancelled")).toBe(false);
  });
});