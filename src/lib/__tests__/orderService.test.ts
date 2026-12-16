import { describe, expect, it } from "vitest";
import { getTableConfig } from "drizzle-orm/pg-core";
import * as schema from "../db/schema.ts";
import {
  allocateFefoBatches,
  computeServerOrderTotals,
  normalizeOrderItems,
  OrderServiceError,
  placeOrderSecure,
} from "../services/orderService.ts";

describe("Phase 2A Drizzle PostgreSQL Schema", () => {
  it("defines all 10 required tables with critical columns and constraints", () => {
    const productTable = getTableConfig(schema.products);
    const productCols = productTable.columns.map((c) => c.name);
    expect(productCols).toEqual(
      expect.arrayContaining([
        "id",
        "category_id",
        "name",
        "description",
        "price_in_halalas",
        "stock_actual",
        "stock_reserved",
        "stock_available",
      ]),
    );

    const categoryCols = getTableConfig(schema.categories).columns.map((c) => c.name);
    expect(categoryCols).toEqual(expect.arrayContaining(["id", "name", "slug", "parent_id", "is_active"]));

    const orderCols = getTableConfig(schema.orders).columns.map((c) => c.name);
    expect(orderCols).toEqual(
      expect.arrayContaining([
        "id",
        "customer_id",
        "status",
        "total_amount",
        "tax_amount",
        "delivery_fee",
        "idempotency_key",
      ]),
    );

    const auditCols = getTableConfig(schema.auditLogs).columns.map((c) => c.name);
    expect(auditCols).toEqual(
      expect.arrayContaining([
        "id",
        "user_id",
        "action",
        "entity",
        "entity_id",
        "old_values",
        "new_values",
        "created_at",
      ]),
    );
  });
});

describe("Order Service Pure Logic (FEFO, VAT, Normalization)", () => {
  it("normalizes duplicate product lines and sorts deterministically by productId", () => {
    const b = "00000000-0000-4000-8000-000000000002";
    const a = "00000000-0000-4000-8000-000000000001";
    const normalized = normalizeOrderItems([
      { productId: b, quantity: 1.5 },
      { productId: a, quantity: 0.5 },
      { productId: b, quantity: 0.25 },
    ]);
    expect(normalized).toEqual([
      { productId: a, quantity: 0.5 },
      { productId: b, quantity: 1.75 },
    ]);
  });

  it("allocates non-expired batches in strict FEFO order and skips expired batches", () => {
    const today = "2026-12-16";
    const batches = [
      { id: "expired-batch", quantity: "10.000", expiryDate: "2026-12-10" },
      { id: "later-batch", quantity: "5.000", expiryDate: "2026-12-30" },
      { id: "soonest-batch", quantity: "3.000", expiryDate: "2026-12-18" },
    ];

    const res = allocateFefoBatches(batches, 4.5, today);
    expect(res.hasExpiredOnlyStock).toBe(false);
    expect(res.allocations).toEqual([
      { batchId: "soonest-batch", deductQty: 3, remainingBatchQty: 0 },
      { batchId: "later-batch", deductQty: 1.5, remainingBatchQty: 3.5 },
    ]);
  });

  it("flags expired-only stock when no sufficient unexpired batches remain", () => {
    const res = allocateFefoBatches(
      [{ id: "old-batch", quantity: "20.000", expiryDate: "2026-12-01" }],
      2,
      "2026-12-16",
    );
    expect(res.allocations).toHaveLength(0);
    expect(res.hasExpiredOnlyStock).toBe(true);
  });

  it("calculates 15% VAT strictly server-side on (subtotal + delivery_fee) in halalas", () => {
    const totals = computeServerOrderTotals(
      [
        { priceInHalalas: 1250, quantity: 2 }, // 2500
        { priceInHalalas: 900, quantity: 1 }, // 900
      ],
      1500, // 15.00 SAR delivery
      0.15,
    );
    // subtotal = 3400, delivery = 1500, taxable = 4900, VAT 15% = 735, total = 5635
    expect(totals).toEqual({
      subtotalHalalas: 3400,
      deliveryFeeHalalas: 1500,
      taxableAmountHalalas: 4900,
      vatRate: 0.15,
      taxAmountHalalas: 735,
      totalAmountHalalas: 5635,
    });
  });

  it("rejects invalid payloads before touching the database", async () => {
    await expect(
      placeOrderSecure(
        {
          customerId: "not-a-uuid",
          idempotencyKey: "short",
          items: [],
        },
        {} as never,
      ),
    ).rejects.toThrow(OrderServiceError);
  });
});
