try {
  (process as { loadEnvFile?: () => void }).loadEnvFile?.();
} catch {
  // .env file is optional when environment variables are already injected
}

import { asc, eq } from "drizzle-orm";
import { closeDb, getDb, type Database } from "./index.ts";
import {
  auditLogs,
  orderItems,
  orderStatusHistory,
  orders,
  products,
  roles,
  stockMovements,
  storeSettings,
  users,
} from "./schema.ts";
import { hashPasswordScrypt } from "./seed.ts";

const DEMO_CUSTOMERS = [
  { email: "sara.alotaibi@fresh.sa", name: "سارة العتيبي", phone: "0551122334", city: "الرياض", district: "حي النرجس" },
  { email: "khalid.alharbi@fresh.sa", name: "خالد الحربي", phone: "0504455667", city: "الرياض", district: "حي الملقا" },
  { email: "noura.alqhtani@fresh.sa", name: "نورة القحطاني", phone: "0567788990", city: "جدة", district: "حي الروضة" },
  { email: "fahad.aldosari@fresh.sa", name: "فهد الدوسري", phone: "0542233445", city: "الدمام", district: "حي الشاطئ" },
  { email: "reem.alzahrani@fresh.sa", name: "ريم الزهراني", phone: "0539988776", city: "الرياض", district: "حي الياسمين" },
];

const DEMO_STATUS_PLAN = [
  { status: "delivered", paymentStatus: "paid", daysAgo: 12, hoursOffset: 2 },
  { status: "delivered", paymentStatus: "paid", daysAgo: 9, hoursOffset: 4 },
  { status: "delivered", paymentStatus: "paid", daysAgo: 6, hoursOffset: 1 },
  { status: "out_for_delivery", paymentStatus: "pending", daysAgo: 2, hoursOffset: 3 },
  { status: "preparing", paymentStatus: "pending", daysAgo: 1, hoursOffset: 5 },
  { status: "confirmed", paymentStatus: "pending", daysAgo: 0, hoursOffset: 4 },
  { status: "placed", paymentStatus: "pending", daysAgo: 0, hoursOffset: 1 },
  { status: "cancelled", paymentStatus: "refunded", daysAgo: 4, hoursOffset: 6 },
];

function buildTimelineStatuses(targetStatus: string): string[] {
  if (targetStatus === "cancelled") return ["placed", "cancelled"];
  const flow = ["placed", "confirmed", "preparing", "out_for_delivery", "delivered"];
  const idx = flow.indexOf(targetStatus);
  return idx >= 0 ? flow.slice(0, idx + 1) : ["placed"];
}

export async function runSeedDemoOrders(dbArg?: Database, actorId?: string | null) {
  const db = dbArg || getDb();
  let createdCount = 0;

  await db.transaction(async (tx) => {
    await tx.insert(roles).values({ name: "customer", description: "عميل المتجر" }).onConflictDoNothing({
      target: roles.name,
    });

    const existingProducts = await tx
      .select()
      .from(products)
      .where(eq(products.isActive, true))
      .orderBy(asc(products.sortOrder))
      .limit(20);

    if (existingProducts.length === 0) {
      throw new Error("لا توجد منتجات نشطة لإنشاء طلبات تجريبية. شغّل npm run seed أولاً.");
    }

    const [settings] = await tx.select().from(storeSettings).where(eq(storeSettings.id, 1)).limit(1);
    const vatRate = Number(settings?.vatRate ?? 0.15);
    const defaultDeliveryFee = Number(settings?.deliveryFee ?? 1500);
    const freeDeliveryOver = Number(settings?.freeDeliveryOverHalalas ?? 10000);

    let customerRows = await tx
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.role, "customer"))
      .orderBy(asc(users.createdAt))
      .limit(20);

    if (customerRows.length === 0) {
      for (const c of DEMO_CUSTOMERS) {
        await tx
          .insert(users)
          .values({
            email: c.email,
            passwordHash: hashPasswordScrypt("FreshCustomer#2026"),
            role: "customer",
            isActive: true,
          })
          .onConflictDoNothing({ target: users.email });
      }
      customerRows = await tx
        .select({ id: users.id, email: users.email })
        .from(users)
        .where(eq(users.role, "customer"))
        .orderBy(asc(users.createdAt))
        .limit(20);
    }

    const existingDemoKeys = new Set(
      (
        await tx
          .select({ idempotencyKey: orders.idempotencyKey })
          .from(orders)
      ).map((r) => r.idempotencyKey),
    );

    const nowMs = Date.now();
    for (let i = 0; i < DEMO_STATUS_PLAN.length; i += 1) {
      const plan = DEMO_STATUS_PLAN[i];
      const idempotencyKey = `seed-demo-order-v1-${i + 1}`;
      if (existingDemoKeys.has(idempotencyKey)) continue;

      const customer = customerRows[i % customerRows.length];
      const profile = DEMO_CUSTOMERS[i % DEMO_CUSTOMERS.length];
      const primaryProduct = existingProducts[i % existingProducts.length];
      const secondaryProduct = existingProducts[(i + 1) % existingProducts.length];

      const chosen =
        secondaryProduct.id === primaryProduct.id
          ? [{ product: primaryProduct, qty: 2 }]
          : [
              { product: primaryProduct, qty: 2 },
              { product: secondaryProduct, qty: 1.5 },
            ];

      let subtotalHalalas = 0;
      const lineItems = chosen.map(({ product, qty }) => {
        const unitPrice = product.salePriceInHalalas || product.priceInHalalas;
        subtotalHalalas += Math.round(unitPrice * qty);
        return {
          product,
          qty,
          unitPrice,
        };
      });

      const deliveryFee = subtotalHalalas >= freeDeliveryOver ? 0 : defaultDeliveryFee;
      const taxAmount = Math.round((subtotalHalalas + deliveryFee) * vatRate);
      const totalAmount = subtotalHalalas + deliveryFee + taxAmount;
      const createdAt = new Date(
        nowMs - plan.daysAgo * 86_400_000 - plan.hoursOffset * 3_600_000,
      );
      const code = `FRESH-${9101 + i}`;

      const [insertedOrder] = await tx
        .insert(orders)
        .values({
          code,
          customerId: customer.id,
          customerName: profile.name,
          customerPhone: profile.phone,
          addressLabel: "المنزل",
          addressDetails: `${profile.district}، شارع الأمير محمد`,
          city: profile.city,
          status: plan.status,
          subtotalHalalas,
          discountAmount: 0,
          totalAmount,
          taxAmount,
          deliveryFee,
          paymentMethodId: plan.paymentStatus === "paid" ? "card" : "cash",
          paymentStatus: plan.paymentStatus,
          notes: "طلب عرض تجريبي لبيانات لوحة الإدارة",
          stockDeducted: plan.status !== "cancelled",
          idempotencyKey,
          createdAt,
          updatedAt: createdAt,
        })
        .returning();

      for (const line of lineItems) {
        await tx.insert(orderItems).values({
          orderId: insertedOrder.id,
          productId: line.product.id,
          productName: line.product.name,
          unitLabel: line.product.unitLabel || "الكيلو",
          quantity: line.qty.toFixed(3),
          unitPrice: line.unitPrice,
        });

        if (plan.status !== "cancelled") {
          await tx.insert(stockMovements).values({
            productId: line.product.id,
            orderId: insertedOrder.id,
            type: "order_deduct",
            quantityChange: (-line.qty).toFixed(3),
            stockBefore: Number(line.product.stockActual || 0).toFixed(3),
            stockAfter: Number(line.product.stockActual || 0).toFixed(3),
            reason: `طلب تجريبي ${code}`,
            actor: actorId || "seed:orders",
            idempotencyKey: `${idempotencyKey}-${line.product.id}`,
            createdAt,
          });
        }
      }

      const timelineStatuses = buildTimelineStatuses(plan.status);
      for (let t = 0; t < timelineStatuses.length; t += 1) {
        await tx.insert(orderStatusHistory).values({
          orderId: insertedOrder.id,
          status: timelineStatuses[t],
          changedAt: new Date(createdAt.getTime() + t * 20 * 60_000),
          changedBy: actorId || null,
        });
      }

      createdCount += 1;
    }

    if (createdCount > 0) {
      await tx.insert(auditLogs).values({
        userId: actorId || null,
        action: "DEMO_ORDERS_SEEDED",
        entity: "orders",
        entityId: "seed-demo-orders",
        newValues: { createdCount },
      });
    }
  });

  return { createdCount };
}

const isExecutedDirectly =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1]?.endsWith("seed-orders.ts");

if (isExecutedDirectly) {
  runSeedDemoOrders()
    .then(({ createdCount }) => {
      console.info(`Seeded ${createdCount} demo orders successfully.`);
    })
    .catch((err) => {
      console.error("Failed to seed demo orders:", err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    })
    .finally(async () => {
      await closeDb();
    });
}
