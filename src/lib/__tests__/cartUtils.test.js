import { describe, it, expect } from "vitest";
import {
  computeSubtotal,
  computeDeliveryFee,
  computeTotal,
  validateQuantity,
  validateCheckout,
} from "../cartUtils";

const lines = [{ lineTotalHalalas: 1790 }, { lineTotalHalalas: 475 }];

describe("computeSubtotal", () => {
  it("sums line totals", () => {
    expect(computeSubtotal(lines)).toBe(2265);
  });
  it("empty cart is 0", () => {
    expect(computeSubtotal([])).toBe(0);
  });
});

describe("computeDeliveryFee", () => {
  it("is 0 for an empty cart", () => {
    expect(computeDeliveryFee(0, 0)).toBe(0);
  });
  it("applies the flat fee under the free-delivery threshold", () => {
    expect(computeDeliveryFee(2265, 2)).toBe(1500);
  });
  it("is free at the threshold", () => {
    expect(computeDeliveryFee(10000, 5)).toBe(0);
  });
  it("is free above the threshold", () => {
    expect(computeDeliveryFee(15000, 5)).toBe(0);
  });
});

describe("computeTotal", () => {
  it("adds subtotal and delivery fee", () => {
    expect(computeTotal(2265, 1500)).toBe(3765);
  });
  it("works with free delivery", () => {
    expect(computeTotal(12000, 0)).toBe(12000);
  });
});

describe("validateQuantity", () => {
  it("accepts a valid integer piece quantity", () => {
    expect(validateQuantity(2, 1).valid).toBe(true);
  });
  it("rejects a quantity below the minimum", () => {
    expect(validateQuantity(0, 1).valid).toBe(false);
  });
  it("accepts a valid half-kilo quantity", () => {
    expect(validateQuantity(1.5, 0.5).valid).toBe(true);
  });
  it("rejects a non-step quantity for weight items", () => {
    expect(validateQuantity(1.3, 0.5).valid).toBe(false);
  });
  it("rejects a decimal quantity for piece items", () => {
    expect(validateQuantity(1.5, 1).valid).toBe(false);
  });
});

describe("validateCheckout", () => {
  it("passes with cart, address, and payment", () => {
    expect(validateCheckout({ itemCount: 2, addressId: "addr1", paymentMethodId: "cash" }).valid).toBe(true);
  });
  it("fails on empty cart", () => {
    const r = validateCheckout({ itemCount: 0, addressId: "addr1", paymentMethodId: "cash" });
    expect(r.valid).toBe(false);
    expect(r.errors.cart).toBeDefined();
  });
  it("fails without an address", () => {
    const r = validateCheckout({ itemCount: 2, addressId: null, paymentMethodId: "cash" });
    expect(r.valid).toBe(false);
    expect(r.errors.address).toBeDefined();
  });
  it("fails without a payment method", () => {
    const r = validateCheckout({ itemCount: 2, addressId: "addr1", paymentMethodId: null });
    expect(r.valid).toBe(false);
    expect(r.errors.payment).toBeDefined();
  });
});