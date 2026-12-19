import { randomBytes, scryptSync } from "node:crypto";

try {
  (process as { loadEnvFile?: () => void }).loadEnvFile?.();
} catch {
  // .env file is optional when environment variables are already injected
}
import { eq } from "drizzle-orm";
import { closeDb, getDb } from "./index.ts";
import {
  categories,
  inventoryBatches,
  products,
  roles,
  stockMovements,
  storeSettings,
  users,
} from "./schema.ts";

/**
 * Generates a salted scrypt password hash in portable PHC-like format.
 */
export function hashPasswordScrypt(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex");
  return `scrypt$16384$8$1$${salt}$${derivedKey}`;
}

function futureDateIso(daysFromNow: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + daysFromNow);
  return date.toISOString().slice(0, 10);
}

export async function runSeed(): Promise<void> {
  const db = getDb();

  const configuredPassword = process.env.SEED_ADMIN_PASSWORD?.trim();
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || "admin@fresh.sa").trim().toLowerCase();
  let adminSeeded = false;

  await db.transaction(async (tx) => {
    // 1. Seed all enterprise & legacy RBAC roles so users.role FK supports full assignment
    await tx
      .insert(roles)
      .values([
        { name: "system_admin", description: "مدير النظام الأعلى" },
        { name: "owner", description: "مالك المتجر" },
        { name: "admin", description: "مدير النظام الكامل" },
        { name: "manager", description: "مدير المتجر والعمليات" },
        { name: "sales", description: "المبيعات والعروض" },
        { name: "warehouse", description: "إدارة المستودع والمخزون" },
        { name: "purchasing", description: "المشتريات والتوريد" },
        { name: "accountant", description: "المحاسبة والمالية" },
        { name: "delivery_supervisor", description: "مشرف التوصيل" },
        { name: "driver", description: "مندوب التوصيل" },
        { name: "staff", description: "موظف التجهيز والمبيعات" },
        { name: "viewer", description: "مراقب تقارير وطلبات (قراءة فقط)" },
        { name: "customer", description: "عميل المتجر" },
      ])
      .onConflictDoNothing({ target: roles.name });

    // 2. Seed singleton store_settings with full operational & delivery defaults
    await tx
      .insert(storeSettings)
      .values({
        id: 1,
        storeName: "FRESH",
        logo: "",
        phone: "920000000",
        email: "support@fresh.sa",
        addressLine: "الرياض، المملكة العربية السعودية",
        openingHours: "٨ص – ١٢م يومياً",
        isOpen: true,
        vatRate: "0.1500",
        minOrderHalalas: 2000,
        deliveryFee: 1500,
        freeDeliveryOverHalalas: 10000,
        currency: "SAR",
      })
      .onConflictDoNothing({ target: storeSettings.id });

    // 3. Seed admin user strictly from SEED_ADMIN_EMAIL/SEED_ADMIN_PASSWORD when configured
    if (configuredPassword) {
      const existingAdmin = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, adminEmail))
        .limit(1);

      if (existingAdmin.length === 0) {
        await tx.insert(users).values({
          email: adminEmail,
          passwordHash: hashPasswordScrypt(configuredPassword),
          role: "admin",
          isActive: true,
        });
        adminSeeded = true;
      }
    }

    // 4. Seed 3 categories (فواكه، خضروات، تمور) with slugs, emoji & sort order
    const seedCategories = [
      { name: "فواكه", slug: "fruits", emoji: "🍎", sortOrder: 0, isActive: true },
      { name: "خضروات", slug: "vegetables", emoji: "🥕", sortOrder: 1, isActive: true },
      { name: "تمور", slug: "dates", emoji: "🌴", sortOrder: 2, isActive: true },
    ];

    await tx
      .insert(categories)
      .values(seedCategories)
      .onConflictDoNothing({ target: categories.slug });

    const categoryRows = await tx.select().from(categories);
    const categoryIdBySlug = new Map(categoryRows.map((c) => [c.slug, c.id]));

    // 5. Seed 5 sample products with prices in halalas + FEFO inventory batches + stock ledger
    const sampleProducts = [
      {
        categorySlug: "fruits",
        name: "تفاح أحمر طازج (كجم)",
        nameEn: "Fresh Red Apples",
        description: "تفاح أحمر مقرمش مختار يومياً من المزارع المعتمدة",
        image: "/products/apple.svg",
        unit: "kg",
        unitLabel: "الكيلو",
        step: "0.500",
        priceInHalalas: 1250,
        stockActual: "40.000",
        batchCostPrice: 850,
        expiryDays: 21,
        tags: ["featured", "popular"],
        sortOrder: 0,
      },
      {
        categorySlug: "fruits",
        name: "برتقال عصير طازج (كجم)",
        nameEn: "Fresh Juice Oranges",
        description: "برتقال عصيري غني بالفيتامينات ومناسب للعصر اليومي",
        image: "/products/orange.svg",
        unit: "kg",
        unitLabel: "الكيلو",
        step: "0.500",
        priceInHalalas: 900,
        stockActual: "60.000",
        batchCostPrice: 600,
        expiryDays: 18,
        tags: ["popular"],
        sortOrder: 1,
      },
      {
        categorySlug: "vegetables",
        name: "طماطم بلدي محمي (كجم)",
        nameEn: "Local Greenhouse Tomatoes",
        description: "طماطم طازجة قطف صباحي من البيوت المحمية",
        image: "/products/tomato.svg",
        unit: "kg",
        unitLabel: "الكيلو",
        step: "0.500",
        priceInHalalas: 750,
        stockActual: "50.000",
        batchCostPrice: 480,
        expiryDays: 7,
        tags: ["featured"],
        sortOrder: 2,
      },
      {
        categorySlug: "vegetables",
        name: "خيار طازج مقرمش (كجم)",
        nameEn: "Fresh Crispy Cucumbers",
        description: "خيار خضار طازج مثالي للسلطات اليومية",
        image: "/products/cucumber.svg",
        unit: "kg",
        unitLabel: "الكيلو",
        step: "0.500",
        priceInHalalas: 650,
        stockActual: "45.000",
        batchCostPrice: 400,
        expiryDays: 6,
        tags: ["popular"],
        sortOrder: 3,
      },
      {
        categorySlug: "dates",
        name: "تمر خلاص الأحساء الفاخر (كجم)",
        nameEn: "Luxury Al-Ahsa Khalas Dates",
        description: "تمر خلاص سعودي فاخر من مزارع الأحساء مختار بعناية",
        image: "/products/dates.svg",
        unit: "kg",
        unitLabel: "الكيلو",
        step: "0.500",
        priceInHalalas: 4500,
        stockActual: "30.000",
        batchCostPrice: 3100,
        expiryDays: 180,
        tags: ["featured", "seasonal"],
        sortOrder: 4,
      },
    ];

    const existingProducts = await tx
      .select({ id: products.id, name: products.name })
      .from(products);
    const existingProductNames = new Set(existingProducts.map((p) => p.name));

    for (const item of sampleProducts) {
      if (existingProductNames.has(item.name)) continue;

      const categoryId = categoryIdBySlug.get(item.categorySlug);
      if (!categoryId) {
        throw new Error(`Missing seeded category for slug: ${item.categorySlug}`);
      }

      const expiryDate = futureDateIso(item.expiryDays);
      const [createdProduct] = await tx
        .insert(products)
        .values({
          categoryId,
          name: item.name,
          nameEn: item.nameEn,
          description: item.description,
          image: item.image,
          images: [item.image],
          variantImages: {},
          unit: item.unit,
          unitLabel: item.unitLabel,
          minQty: item.step,
          maxQty: "50.000",
          step: item.step,
          tags: item.tags,
          sortOrder: item.sortOrder,
          expiryDate,
          priceInHalalas: item.priceInHalalas,
          stockActual: item.stockActual,
          stockReserved: "0.000",
          isActive: true,
        })
        .returning({ id: products.id });

      await tx.insert(inventoryBatches).values({
        productId: createdProduct.id,
        quantity: item.stockActual,
        expiryDate,
        costPrice: item.batchCostPrice,
      });

      await tx.insert(stockMovements).values({
        productId: createdProduct.id,
        type: "admin_adjust",
        quantityChange: item.stockActual,
        stockBefore: "0.000",
        stockAfter: item.stockActual,
        reason: "رصيد افتتاحي من البذرة الأولية",
        actor: "seed",
      });
    }
  });

  console.info(
    `Seed completed successfully for RBAC roles, store settings, 3 categories, and 5 products${adminSeeded ? ` (admin: ${adminEmail})` : ""}.`,
  );
  if (!configuredPassword) {
    console.info(
      "Note: SEED_ADMIN_PASSWORD was not set; skipped creating an admin user. Configure SEED_ADMIN_PASSWORD or create the first admin at /admin/setup.",
    );
  }
}

const isExecutedDirectly =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1]?.endsWith("seed.ts");

if (isExecutedDirectly) {
  runSeed()
    .catch((err) => {
      console.error("Database seeding failed:", err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    })
    .finally(async () => {
      await closeDb();
    });
}
