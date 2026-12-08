import { describe, it, expect } from "vitest";
import {
  validateStoreSettings,
  canManageStoreSettings,
  DEFAULT_STORE_SETTINGS,
} from "../adminValidation";

const valid = () => ({ ...DEFAULT_STORE_SETTINGS });

describe("validateStoreSettings", () => {
  it("accepts the default configuration", () => {
    expect(validateStoreSettings(valid()).valid).toBe(true);
  });

  it("requires a store name", () => {
    const r = validateStoreSettings({ ...valid(), storeName: "   " });
    expect(r.valid).toBe(false);
    expect(r.errors.storeName).toBeDefined();
  });

  it("allows an empty email but rejects a malformed one", () => {
    expect(validateStoreSettings({ ...valid(), email: "" }).valid).toBe(true);
    expect(validateStoreSettings({ ...valid(), email: "not-an-email" }).errors.email).toBeDefined();
  });

  it("rejects a negative delivery fee", () => {
    const r = validateStoreSettings({ ...valid(), deliveryFeeHalalas: -1 });
    expect(r.valid).toBe(false);
    expect(r.errors.deliveryFeeHalalas).toBeDefined();
  });

  it("rejects a non-integer minimum order (must be halalas)", () => {
    const r = validateStoreSettings({ ...valid(), minOrderHalalas: 12.5 });
    expect(r.valid).toBe(false);
    expect(r.errors.minOrderHalalas).toBeDefined();
  });

  it("rejects a missing fee", () => {
    const r = validateStoreSettings({ ...valid(), deliveryFeeHalalas: undefined });
    expect(r.errors.deliveryFeeHalalas).toBeDefined();
  });
});

describe("canManageStoreSettings", () => {
  it("allows administrators", () => {
    expect(canManageStoreSettings({ role: "admin" })).toBe(true);
  });

  it("blocks regular users, guests, and missing users", () => {
    expect(canManageStoreSettings({ role: "user" })).toBe(false);
    expect(canManageStoreSettings(null)).toBe(false);
    expect(canManageStoreSettings(undefined)).toBe(false);
  });
});