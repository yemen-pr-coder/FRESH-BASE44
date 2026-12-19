import { randomBytes } from "node:crypto";
import { and, asc, eq, gt, gte, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Database } from "../db/index.ts";
import {
  auditLogs,
  inventoryBatches,
  orderItems,
  orderStatusHistory,
  orders,
  products,
  stockMovements,
  storeSettings,
  users,
} from "../db/schema.ts";

export const PlaceOrderItemSchema = z.object({
  productId: z.string().uuid("معرّف المنتج غير صالح"),
  quantity: z
    .number()
    .finite("الكمية غير صالحة")
    .positive("يجب أن تكون الكمية أكبر من صفر")
    .max(1000, "تتجاوز الكمية الحد الأقصى المسموح"),
});

export const PlaceOrderInputSchema = z.object({
  customerId: z.string().uuid("معرّف العميل غير صالح"),
  idempotencyKey: z
    .string()
    .trim()
    .min(8, "مفتاح عدم التكرار قصير جداً")
    .max(128, "مفتاح عدم التكرار طويل جداً"),
  items: z
    .array(PlaceOrderItemSchema)
    .min(1, "السلة فارغة — أضف منتجاً واحداً على الأقل")
    .max(100, "عدد المنتجات في الطلب يتجاوز الحد الأقصى"),
  customerName: z.string().trim().max(160).optional(),
  customerPhone: z.string().trim().max(32).optional(),
  addressLabel: z.string().trim().max(160).optional(),
  addressDetails: z.string().trim().max(400).optional(),
  city: z.string().trim().max(120).optional(),
  paymentMethodId: z.string().trim().max(32).optional(),
  notes: z.string().trim().max(500).optional(),
});

export type PlaceOrderInput = z.infer<typeof PlaceOrderInputSchema>;

export type OrderErrorCode =
  | "VALIDATION_ERROR"
  | "STORE_CLOSED"
  | "CUSTOMER_UNAVAILABLE"
  | "IDEMPOTENCY_CONFLICT"
  | "PRODUCT_NOT_FOUND"
  | "PRODUCT_INACTIVE"
  | "PRODUCT_EXPIRED"
  | "INSUFFICIENT_STOCK"
  | "ORDER_CREATION_FAILED";

export class OrderServiceError extends Error {
  readonly code: OrderErrorCode;
  readonly status: number;

  constructor(code: OrderErrorCode, message: string, status = 400) {
    super(message);
    this.name = "OrderServiceError";
    this.code = code;
    this.status = status;
  }
}

export interface ServerOrderTotals {
  subtotalHalalas: number;
  deliveryFeeHalalas: number;
  taxableAmountHalalas: number;
  vatRate: number;
  taxAmountHalalas: number;
  totalAmountHalalas: number;
}

export interface FefoBatchCandidate {
  id: string;
  quantity: string | number;
  expiryDate: string;
}

export interface FefoAllocation {
  batchId: string;
  deductQty: number;
  remainingBatchQty: number;
}

export interface PlaceOrderResult {
  idempotentReplay: boolean;
  order: {
    id: string;
    code: string;
    customerId: string;
    customerName: string;
    customerPhone: string;
    addressLabel: string;
    addressDetails: string;
    city: string;
    status: string;
    subtotalHalalas: number;
    totalAmount: number;
    taxAmount: number;
    deliveryFee: number;
    paymentMethodId: string;
    paymentStatus: string;
    stockDeducted: boolean;
    idempotencyKey: string;
    createdAt: Date;
  };
  items: Array<{
    id: string;
    orderId: string;
    productId: string;
    productName: string;
    unitLabel: string;
    quantity: string;
    unitPrice: number;
  }>;
  totals: ServerOrderTotals;
}

/**
 * Normalizes duplicate productId lines and sorts deterministically by productId
 * so concurrent PostgreSQL row locks (`FOR UPDATE`) never deadlock.
 */
export function normalizeOrderItems(
  items: Array<{ productId: string; quantity: number }>,
): Array<{ productId: string; quantity: number }> {
  const aggregated = new Map<string, number>();
  for (const item of items) {
    const prev = aggregated.get(item.productId) ?? 0;
    const next = Math.round((prev + item.quantity) * 1000) / 1000;
    aggregated.set(item.productId, next);
  }
  return Array.from(aggregated.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([productId, quantity]) => ({ productId, quantity }));
}

/**
 * Allocates requested quantity across non-expired batches ordered by FEFO
 * (First Expired, First Out). Uses integer milli-units to eliminate float drift.
 */
export function allocateFefoBatches(
  batches: FefoBatchCandidate[],
  requestedQty: number,
  todayIso: string = new Date().toISOString().slice(0, 10),
): {
  allocations: FefoAllocation[];
  totalValidAvailable: number;
  hasExpiredOnlyStock: boolean;
} {
  const toMilli = (val: string | number): number => Math.round(Number(val) * 1000);
  const neededMilli = toMilli(requestedQty);

  const nonExpired = batches
    .filter((b) => b.expiryDate >= todayIso && toMilli(b.quantity) > 0)
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

  const expiredWithStock = batches.some(
    (b) => b.expiryDate < todayIso && toMilli(b.quantity) > 0,
  );

  let validMilli = 0;
  for (const b of nonExpired) {
    validMilli += toMilli(b.quantity);
  }

  if (validMilli < neededMilli) {
    return {
      allocations: [],
      totalValidAvailable: validMilli / 1000,
      hasExpiredOnlyStock: expiredWithStock && validMilli < neededMilli,
    };
  }

  let remainingMilli = neededMilli;
  const allocations: FefoAllocation[] = [];

  for (const batch of nonExpired) {
    if (remainingMilli <= 0) break;
    const batchMilli = toMilli(batch.quantity);
    const takeMilli = Math.min(batchMilli, remainingMilli);
    allocations.push({
      batchId: batch.id,
      deductQty: takeMilli / 1000,
      remainingBatchQty: (batchMilli - takeMilli) / 1000,
    });
    remainingMilli -= takeMilli;
  }

  return {
    allocations,
    totalValidAvailable: validMilli / 1000,
    hasExpiredOnlyStock: false,
  };
}

/**
 * Computes authoritative order totals strictly server-side in integer halalas.
 * Confirmed policy: 15% VAT applies to (products subtotal + delivery_fee).
 */
export function computeServerOrderTotals(
  pricedLines: Array<{ priceInHalalas: number; quantity: number }>,
  deliveryFeeHalalas: number,
  vatRate: number,
): ServerOrderTotals {
  const subtotalHalalas = pricedLines.reduce(
    (sum, line) => sum + Math.round(line.priceInHalalas * line.quantity),
    0,
  );
  const safeDeliveryFee = Math.max(0, Math.round(deliveryFeeHalalas));
  const taxableAmountHalalas = subtotalHalalas + safeDeliveryFee;
  const taxAmountHalalas = Math.round(taxableAmountHalalas * vatRate);
  const totalAmountHalalas = taxableAmountHalalas + taxAmountHalalas;

  return {
    subtotalHalalas,
    deliveryFeeHalalas: safeDeliveryFee,
    taxableAmountHalalas,
    vatRate,
    taxAmountHalalas,
    totalAmountHalalas,
  };
}

function formatQtyNumeric(qty: number): string {
  return qty.toFixed(3);
}

function isPgUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const errObj = error as { code?: unknown; cause?: { code?: unknown } };
  return errObj.code === "23505" || errObj.cause?.code === "23505";
}

function generateOrderCode(): string {
  return `FRESH-${randomBytes(3).toString("hex").toUpperCase()}`;
}

/**
 * Creates a customer order inside a single atomic PostgreSQL transaction.
 */
export async function placeOrderSecure(
  rawInput: PlaceOrderInput,
  db: Database = getDb(),
): Promise<PlaceOrderResult> {
  const parsed = PlaceOrderInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new OrderServiceError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message || "بيانات الطلب غير صالحة",
      400,
    );
  }

  const input = parsed.data;
  const normalizedItems = normalizeOrderItems(input.items);

  try {
    return await db.transaction(async (tx) => {
      // 1. Idempotency check (early return inside transaction if key already exists)
      const [existingOrder] = await tx
        .select()
        .from(orders)
        .where(eq(orders.idempotencyKey, input.idempotencyKey))
        .limit(1);

      if (existingOrder) {
        if (existingOrder.customerId !== input.customerId) {
          throw new OrderServiceError(
            "IDEMPOTENCY_CONFLICT",
            "مفتاح عدم التكرار مستخدم مسبقاً لحساب آخر",
            409,
          );
        }

        const existingItems = await tx
          .select()
          .from(orderItems)
          .where(eq(orderItems.orderId, existingOrder.id));

        const existingSubtotal =
          existingOrder.subtotalHalalas > 0
            ? existingOrder.subtotalHalalas
            : existingItems.reduce(
                (sum, row) => sum + Math.round(row.unitPrice * Number(row.quantity)),
                0,
              );

        const taxable = existingSubtotal + existingOrder.deliveryFee;
        const derivedVatRate =
          taxable > 0 ? Number((existingOrder.taxAmount / taxable).toFixed(4)) : 0.15;

        return {
          idempotentReplay: true,
          order: existingOrder,
          items: existingItems,
          totals: {
            subtotalHalalas: existingSubtotal,
            deliveryFeeHalalas: existingOrder.deliveryFee,
            taxableAmountHalalas: taxable,
            vatRate: derivedVatRate,
            taxAmountHalalas: existingOrder.taxAmount,
            totalAmountHalalas: existingOrder.totalAmount,
          },
        };
      }

      // 2. Verify store is open (authoritative store_settings row)
      const [settings] = await tx
        .select()
        .from(storeSettings)
        .where(eq(storeSettings.id, 1))
        .for("share")
        .limit(1);

      if (!settings || !settings.isOpen) {
        throw new OrderServiceError(
          "STORE_CLOSED",
          "المتجر مغلق حالياً ولا يمكن استقبال طلبات جديدة",
          409,
        );
      }

      // 3. Verify customer exists and is active
      const [customer] = await tx
        .select({ id: users.id, isActive: users.isActive })
        .from(users)
        .where(eq(users.id, input.customerId))
        .limit(1);

      if (!customer || !customer.isActive) {
        throw new OrderServiceError(
          "CUSTOMER_UNAVAILABLE",
          "حساب العميل غير موجود أو غير نشط",
          403,
        );
      }

      // 4. Lock requested product rows deterministically in sorted productId order
      const productIds = normalizedItems.map((item) => item.productId);
      const lockedProducts = await tx
        .select()
        .from(products)
        .where(inArray(products.id, productIds))
        .orderBy(asc(products.id))
        .for("update");

      const productById = new Map(lockedProducts.map((p) => [p.id, p]));

      const pricedLines: Array<{
        productId: string;
        productName: string;
        unitLabel: string;
        quantity: number;
        priceInHalalas: number;
        stockBefore: string;
        stockAfter: string;
        batchDeductions: FefoAllocation[];
      }> = [];

      const todayIso = new Date().toISOString().slice(0, 10);

      // 5. Validate availability + non-expired FEFO batches & deduct atomically
      for (const item of normalizedItems) {
        const product = productById.get(item.productId);
        if (!product) {
          throw new OrderServiceError("PRODUCT_NOT_FOUND", "أحد المنتجات المطلوبة غير موجود", 404);
        }
        if (!product.isActive) {
          throw new OrderServiceError(
            "PRODUCT_INACTIVE",
            `المنتج "${product.name}" غير متاح للبيع حالياً`,
            409,
          );
        }

        const effectiveUnitPrice =
          product.salePriceInHalalas && product.salePriceInHalalas > 0
            ? product.salePriceInHalalas
            : product.priceInHalalas;

        const availableNum = Number(product.stockActual) - Number(product.stockReserved);
        if (availableNum + 1e-9 < item.quantity) {
          throw new OrderServiceError(
            "INSUFFICIENT_STOCK",
            `الكمية المطلوبة من "${product.name}" غير متوفرة بالمخزون`,
            409,
          );
        }

        const productBatches = await tx
          .select({
            id: inventoryBatches.id,
            quantity: inventoryBatches.quantity,
            expiryDate: inventoryBatches.expiryDate,
          })
          .from(inventoryBatches)
          .where(
            and(
              eq(inventoryBatches.productId, item.productId),
              gt(inventoryBatches.quantity, "0.000"),
            ),
          )
          .orderBy(asc(inventoryBatches.expiryDate), asc(inventoryBatches.createdAt))
          .for("update");

        const { allocations, hasExpiredOnlyStock } = allocateFefoBatches(
          productBatches,
          item.quantity,
          todayIso,
        );

        if (allocations.length === 0) {
          if (hasExpiredOnlyStock) {
            throw new OrderServiceError(
              "PRODUCT_EXPIRED",
              `المنتج "${product.name}" غير صالح للبيع بسبب انتهاء صلاحية الدفعات المتوفرة`,
              409,
            );
          }
          throw new OrderServiceError(
            "INSUFFICIENT_STOCK",
            `الرصيد الصالح غير المنتهي من "${product.name}" لا يكفي للكمية المطلوبة`,
            409,
          );
        }

        for (const alloc of allocations) {
          const qtyStr = formatQtyNumeric(alloc.deductQty);
          const updatedBatches = await tx
            .update(inventoryBatches)
            .set({
              quantity: sql`${inventoryBatches.quantity} - ${qtyStr}::numeric`,
            })
            .where(
              and(
                eq(inventoryBatches.id, alloc.batchId),
                gte(inventoryBatches.quantity, qtyStr),
              ),
            )
            .returning({ id: inventoryBatches.id });

          if (updatedBatches.length !== 1) {
            throw new OrderServiceError(
              "INSUFFICIENT_STOCK",
              `فشل الخصم الذري لدفعة المنتج "${product.name}"`,
              409,
            );
          }
        }

        const itemQtyStr = formatQtyNumeric(item.quantity);
        const updatedProducts = await tx
          .update(products)
          .set({
            stockActual: sql`${products.stockActual} - ${itemQtyStr}::numeric`,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(products.id, item.productId),
              sql`(${products.stockActual} - ${products.stockReserved}) >= ${itemQtyStr}::numeric`,
            ),
          )
          .returning({ stockActual: products.stockActual });

        if (updatedProducts.length !== 1) {
          throw new OrderServiceError(
            "INSUFFICIENT_STOCK",
            `تعذر خصم المخزون للمنتج "${product.name}"`,
            409,
          );
        }

        pricedLines.push({
          productId: item.productId,
          productName: product.name,
          unitLabel: product.unitLabel || "الكيلو",
          quantity: item.quantity,
          priceInHalalas: effectiveUnitPrice,
          stockBefore: product.stockActual,
          stockAfter: updatedProducts[0].stockActual,
          batchDeductions: allocations,
        });
      }

      // 6. Compute subtotal, delivery_fee (honoring freeDeliveryOverHalalas), and VAT server-side
      const rawSubtotal = pricedLines.reduce(
        (sum, line) => sum + Math.round(line.priceInHalalas * line.quantity),
        0,
      );

      if (settings.minOrderHalalas > 0 && rawSubtotal < settings.minOrderHalalas) {
        throw new OrderServiceError(
          "VALIDATION_ERROR",
          `الحد الأدنى للطلب هو ${(settings.minOrderHalalas / 100).toFixed(2)} ر.س`,
          400,
        );
      }

      const effectiveDeliveryFee =
        settings.freeDeliveryOverHalalas > 0 && rawSubtotal >= settings.freeDeliveryOverHalalas
          ? 0
          : settings.deliveryFee;

      const totals = computeServerOrderTotals(
        pricedLines.map((line) => ({
          priceInHalalas: line.priceInHalalas,
          quantity: line.quantity,
        })),
        effectiveDeliveryFee,
        Number(settings.vatRate),
      );

      const orderCode = generateOrderCode();

      // 7. Insert order, order_items, order_status_history, stock_movements, and audit_logs
      const [createdOrder] = await tx
        .insert(orders)
        .values({
          code: orderCode,
          customerId: input.customerId,
          customerName: input.customerName || "",
          customerPhone: input.customerPhone || "",
          addressLabel: input.addressLabel || "",
          addressDetails: input.addressDetails || "",
          city: input.city || "الرياض",
          status: "placed",
          subtotalHalalas: totals.subtotalHalalas,
          discountAmount: 0,
          totalAmount: totals.totalAmountHalalas,
          taxAmount: totals.taxAmountHalalas,
          deliveryFee: totals.deliveryFeeHalalas,
          paymentMethodId: input.paymentMethodId || "cash",
          paymentStatus: "pending",
          notes: input.notes || "",
          stockDeducted: true,
          idempotencyKey: input.idempotencyKey,
        })
        .returning();

      const insertedItems = await tx
        .insert(orderItems)
        .values(
          pricedLines.map((line) => ({
            orderId: createdOrder.id,
            productId: line.productId,
            productName: line.productName,
            unitLabel: line.unitLabel,
            quantity: formatQtyNumeric(line.quantity),
            unitPrice: line.priceInHalalas,
          })),
        )
        .returning();

      await tx.insert(orderStatusHistory).values({
        orderId: createdOrder.id,
        status: "placed",
        changedBy: input.customerId,
      });

      await tx.insert(stockMovements).values(
        pricedLines.map((line) => ({
          productId: line.productId,
          orderId: createdOrder.id,
          type: "order_deduct",
          quantityChange: (-line.quantity).toFixed(3),
          stockBefore: line.stockBefore,
          stockAfter: line.stockAfter,
          reason: `طلب جديد ${orderCode}`,
          actor: input.customerId,
          idempotencyKey: input.idempotencyKey,
        })),
      );

      await tx.insert(auditLogs).values({
        userId: input.customerId,
        action: "ORDER_PLACED_SECURE",
        entity: "orders",
        entityId: createdOrder.id,
        oldValues: {
          stocks: pricedLines.map((l) => ({
            productId: l.productId,
            stockActual: l.stockBefore,
          })),
        },
        newValues: {
          code: orderCode,
          status: createdOrder.status,
          totals,
          idempotencyKey: input.idempotencyKey,
          deductions: pricedLines.map((l) => ({
            productId: l.productId,
            quantity: l.quantity,
            stockActual: l.stockAfter,
            batches: l.batchDeductions,
          })),
        },
      });

      return {
        idempotentReplay: false,
        order: createdOrder,
        items: insertedItems,
        totals,
      };
    });
  } catch (error) {
    if (error instanceof OrderServiceError) {
      throw error;
    }

    if (isPgUniqueViolation(error)) {
      const [winner] = await db
        .select()
        .from(orders)
        .where(eq(orders.idempotencyKey, input.idempotencyKey))
        .limit(1);

      if (winner && winner.customerId === input.customerId) {
        const winnerItems = await db
          .select()
          .from(orderItems)
          .where(eq(orderItems.orderId, winner.id));

        const winnerSubtotal =
          winner.subtotalHalalas > 0
            ? winner.subtotalHalalas
            : winnerItems.reduce(
                (sum, row) => sum + Math.round(row.unitPrice * Number(row.quantity)),
                0,
              );

        const winnerTaxable = winnerSubtotal + winner.deliveryFee;
        const winnerVatRate =
          winnerTaxable > 0 ? Number((winner.taxAmount / winnerTaxable).toFixed(4)) : 0.15;

        return {
          idempotentReplay: true,
          order: winner,
          items: winnerItems,
          totals: {
            subtotalHalalas: winnerSubtotal,
            deliveryFeeHalalas: winner.deliveryFee,
            taxableAmountHalalas: winnerTaxable,
            vatRate: winnerVatRate,
            taxAmountHalalas: winner.taxAmount,
            totalAmountHalalas: winner.totalAmount,
          },
        };
      }
      throw new OrderServiceError("IDEMPOTENCY_CONFLICT", "تعارض في مفتاح عدم التكرار", 409);
    }

    throw new OrderServiceError(
      "ORDER_CREATION_FAILED",
      "تعذر إتمام الطلب حالياً، لم يتم خصم أي كميات من المخزون",
      500,
    );
  }
}
