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
  const generatedPassword = configuredPassword || randomBytes(18).toString("base64url");
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || "admin@fresh.sa").trim().toLowerCase();

  await db.transaction(async (tx) => {
    // 1. Seed canonical RBAC roles
    await tx
      .insert(roles)
      .values([
        { name: "admin", description: "مدير النظام الكامل" },
        { name: "customer", description: "عميل المتجر" },
      ])
      .onConflictDoNothing({ target: roles.name });

    // 2. Seed singleton store_settings (is_open = true, vat_rate = 0.15, delivery_fee = 1500 halalas)
    await tx
      .insert(storeSettings)
      .values({
        id: 1,
        isOpen: true,
        vatRate: "0.1500",
        deliveryFee: 1500,
        currency: "SAR",
      })
      .onConflictDoNothing({ target: storeSettings.id });

    // 3. Seed 1 admin user (idempotent by email)
    const existingAdmin = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, adminEmail))
      .limit(1);

    if (existingAdmin.length === 0) {
      await tx.insert(users).values({
        email: adminEmail,
        passwordHash: hashPasswordScrypt(generatedPassword),
        role: "admin",
        isActive: true,
      });
    }

    // 4. Seed 3 categories (فواكه، خضروات، تمور) with slugs
    const seedCategories = [
      { name: "فواكه", slug: "fruits", isActive: true },
      { name: "خضروات", slug: "vegetables", isActive: true },
      { name: "تمور", slug: "dates", isActive: true },
    ];

    await tx
      .insert(categories)
      .values(seedCategories)
      .onConflictDoNothing({ target: categories.slug });

    const categoryRows = await tx.select().from(categories);
    const categoryIdBySlug = new Map(categoryRows.map((c) => [c.slug, c.id]));

    // 5. Seed 5 sample products with prices in halalas + FEFO inventory batches
    const sampleProducts = [
      {
        categorySlug: "fruits",
        name: "تفاح أحمر طازج (كجم)",
        description: "تفاح أحمر مقرمش مختار يومياً من المزارع المعتمدة",
        priceInHalalas: 1250,
        stockActual: "40.000",
        batchCostPrice: 850,
        expiryDays: 21,
      },
      {
        categorySlug: "fruits",
        name: "برتقال عصير طازج (كجم)",
        description: "برتقال عصيري غني بالفيتامينات ومناسب للعصر اليومي",
        priceInHalalas: 900,
        stockActual: "60.000",
        batchCostPrice: 600,
        expiryDays: 18,
      },
      {
        categorySlug: "vegetables",
        name: "طماطم بلدي محمي (كجم)",
        description: "طماطم طازجة قطف صباحي من البيوت المحمية",
        priceInHalalas: 750,
        stockActual: "50.000",
        batchCostPrice: 480,
        expiryDays: 7,
      },
      {
        categorySlug: "vegetables",
        name: "خيار طازج مقرمش (كجم)",
        description: "خيار خضار طازج مثالي للسلطات اليومية",
        priceInHalalas: 650,
        stockActual: "45.000",
        batchCostPrice: 400,
        expiryDays: 6,
      },
      {
        categorySlug: "dates",
        name: "تمر خلاص الأحساء الفاخر (كجم)",
        description: "تمر خلاص سعودي فاخر من مزارع الأحساء مختار بعناية",
        priceInHalalas: 4500,
        stockActual: "30.000",
        batchCostPrice: 3100,
        expiryDays: 180,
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

      const [createdProduct] = await tx
        .insert(products)
        .values({
          categoryId,
          name: item.name,
          description: item.description,
          priceInHalalas: item.priceInHalalas,
          stockActual: item.stockActual,
          stockReserved: "0.000",
          isActive: true,
        })
        .returning({ id: products.id });

      await tx.insert(inventoryBatches).values({
        productId: createdProduct.id,
        quantity: item.stockActual,
        expiryDate: futureDateIso(item.expiryDays),
        costPrice: item.batchCostPrice,
      });
    }
  });

  console.info(`Seed completed successfully for store settings, 3 categories, 5 products, and admin (${adminEmail}).`);
  if (!configuredPassword) {
    console.info("Note: SEED_ADMIN_PASSWORD was not set; a one-time random password hash was generated for new admin insertion.");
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
