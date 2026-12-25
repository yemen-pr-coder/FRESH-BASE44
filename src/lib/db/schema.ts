import { relations, sql, type SQL } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

/**
 * 1. Roles table — canonical RBAC roles.
 */
export const roles = pgTable("roles", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 64 }).notNull().unique(),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * 2. Users table — storefront customers & ERP/admin staff.
 */
export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    email: varchar("email", { length: 255 }).notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    role: varchar("role", { length: 64 })
      .notNull()
      .references(() => roles.name, { onDelete: "restrict", onUpdate: "cascade" }),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("idx_users_role_active").on(table.role, table.isActive)],
);

/**
 * 3. Store settings — singleton operational, contact & tax configuration.
 *    Monetary fields (delivery_fee, min_order_halalas, free_delivery_over_halalas)
 *    are stored in integer halalas (1 SAR = 100 halalas).
 */
export const storeSettings = pgTable(
  "store_settings",
  {
    id: integer("id").default(1).primaryKey(),
    storeName: varchar("store_name", { length: 120 }).default("FRESH").notNull(),
    logo: text("logo").default("").notNull(),
    phone: varchar("phone", { length: 40 }).default("920000000").notNull(),
    email: varchar("email", { length: 160 }).default("support@fresh.sa").notNull(),
    addressLine: text("address_line").default("الرياض، المملكة العربية السعودية").notNull(),
    openingHours: varchar("opening_hours", { length: 160 }).default("٨ص – ١٢م يومياً").notNull(),
    isOpen: boolean("is_open").default(true).notNull(),
    vatRate: numeric("vat_rate", { precision: 5, scale: 4 }).default("0.1500").notNull(),
    minOrderHalalas: bigint("min_order_halalas", { mode: "number" }).default(2000).notNull(),
    deliveryFee: bigint("delivery_fee", { mode: "number" }).default(1500).notNull(),
    freeDeliveryOverHalalas: bigint("free_delivery_over_halalas", { mode: "number" })
      .default(10000)
      .notNull(),
    currency: varchar("currency", { length: 3 }).default("SAR").notNull(),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check("chk_store_settings_singleton", sql`${table.id} = 1`),
    check("chk_store_settings_vat_range", sql`${table.vatRate} >= 0 AND ${table.vatRate} <= 1`),
    check("chk_store_settings_delivery_nonneg", sql`${table.deliveryFee} >= 0`),
    check("chk_store_settings_min_order_nonneg", sql`${table.minOrderHalalas} >= 0`),
    check("chk_store_settings_free_delivery_nonneg", sql`${table.freeDeliveryOverHalalas} >= 0`),
  ],
);

/**
 * 4. Categories — hierarchical catalog categories with unique SEO slug.
 */
export const categories = pgTable(
  "categories",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 120 }).notNull(),
    slug: varchar("slug", { length: 140 }).notNull().unique(),
    emoji: varchar("emoji", { length: 16 }).default("🧺").notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),
    parentId: uuid("parent_id").references((): AnyPgColumn => categories.id, {
      onDelete: "set null",
    }),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_categories_parent_active").on(table.parentId, table.isActive),
    index("idx_categories_sort").on(table.sortOrder, table.name),
  ],
);

/**
 * 5. Products — fresh produce catalog with halalas pricing, multi-image support,
 *    unit stepping, and computed stock_available.
 */
export const products = pgTable(
  "products",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 200 }).notNull(),
    nameEn: varchar("name_en", { length: 200 }).default("").notNull(),
    description: text("description"),
    priceInHalalas: bigint("price_in_halalas", { mode: "number" }).notNull(),
    salePriceInHalalas: bigint("sale_price_in_halalas", { mode: "number" }),
    image: text("image").default("").notNull(),
    images: jsonb("images")
      .$type<string[]>()
      .default(sql`'[]'::jsonb`)
      .notNull(),
    variantImages: jsonb("variant_images")
      .$type<Record<string, string>>()
      .default(sql`'{}'::jsonb`)
      .notNull(),
    unit: varchar("unit", { length: 24 }).default("kg").notNull(),
    unitLabel: varchar("unit_label", { length: 64 }).default("الكيلو").notNull(),
    minQty: numeric("min_qty", { precision: 10, scale: 3 }).default("0.500").notNull(),
    maxQty: numeric("max_qty", { precision: 10, scale: 3 }).default("50.000").notNull(),
    step: numeric("step", { precision: 10, scale: 3 }).default("0.500").notNull(),
    tags: jsonb("tags")
      .$type<string[]>()
      .default(sql`'[]'::jsonb`)
      .notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),
    expiryDate: date("expiry_date", { mode: "string" }),
    stockActual: numeric("stock_actual", { precision: 10, scale: 3 }).default("0.000").notNull(),
    stockReserved: numeric("stock_reserved", { precision: 10, scale: 3 }).default("0.000").notNull(),
    stockAvailable: numeric("stock_available", { precision: 10, scale: 3 }).generatedAlwaysAs(
      (): SQL => sql`stock_actual - stock_reserved`,
    ),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_products_category_active").on(table.categoryId, table.isActive),
    index("idx_products_sort").on(table.sortOrder, table.name),
    check("chk_products_price_positive", sql`${table.priceInHalalas} > 0`),
    check(
      "chk_products_sale_price_positive",
      sql`${table.salePriceInHalalas} IS NULL OR ${table.salePriceInHalalas} > 0`,
    ),
    check("chk_products_stock_actual_nonneg", sql`${table.stockActual} >= 0`),
    check("chk_products_stock_reserved_nonneg", sql`${table.stockReserved} >= 0`),
    check("chk_products_reserved_lte_actual", sql`${table.stockReserved} <= ${table.stockActual}`),
  ],
);

/**
 * 6. Inventory batches — batch-level quantities, expiry dates (for FEFO), and unit cost in halalas.
 */
export const inventoryBatches = pgTable(
  "inventory_batches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    quantity: numeric("quantity", { precision: 10, scale: 3 }).notNull(),
    expiryDate: date("expiry_date", { mode: "string" }).notNull(),
    costPrice: bigint("cost_price", { mode: "number" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_batches_fefo").on(table.productId, table.expiryDate),
    check("chk_batches_quantity_nonneg", sql`${table.quantity} >= 0`),
    check("chk_batches_cost_nonneg", sql`${table.costPrice} >= 0`),
  ],
);

/**
 * 7. Orders — server-priced customer orders with copied delivery snapshot,
 *    payment tracking, weight/substitution support, and DB-enforced idempotency_key.
 */
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: varchar("code", { length: 32 }).default("").notNull(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    customerName: varchar("customer_name", { length: 160 }).default("").notNull(),
    customerPhone: varchar("customer_phone", { length: 32 }).default("").notNull(),
    addressLabel: varchar("address_label", { length: 160 }).default("").notNull(),
    addressDetails: text("address_details").default("").notNull(),
    city: varchar("city", { length: 120 }).default("الرياض").notNull(),
    status: varchar("status", { length: 32 }).default("placed").notNull(),
    subtotalHalalas: bigint("subtotal_halalas", { mode: "number" }).default(0).notNull(),
    discountAmount: bigint("discount_amount", { mode: "number" }).default(0).notNull(),
    totalAmount: bigint("total_amount", { mode: "number" }).notNull(),
    taxAmount: bigint("tax_amount", { mode: "number" }).notNull(),
    deliveryFee: bigint("delivery_fee", { mode: "number" }).notNull(),
    paymentMethodId: varchar("payment_method_id", { length: 32 }).default("cash").notNull(),
    paymentStatus: varchar("payment_status", { length: 32 }).default("pending").notNull(),
    paymentProvider: varchar("payment_provider", { length: 32 }),
    paymentRef: varchar("payment_ref", { length: 160 }),
    codCollectedBy: uuid("cod_collected_by").references(() => users.id, { onDelete: "set null" }),
    codCollectedAt: timestamp("cod_collected_at", { withTimezone: true }),
    codCollectedAmount: bigint("cod_collected_amount", { mode: "number" }),
    returnInspectionStatus: varchar("return_inspection_status", { length: 32 }),
    returnInspectedBy: uuid("return_inspected_by").references(() => users.id, {
      onDelete: "set null",
    }),
    returnInspectedAt: timestamp("return_inspected_at", { withTimezone: true }),
    returnInspectionNotes: text("return_inspection_notes").default("").notNull(),
    notes: text("notes").default("").notNull(),
    finalWeightKg: numeric("final_weight_kg", { precision: 10, scale: 3 }),
    substitutionApproved: boolean("substitution_approved").default(false).notNull(),
    substitutionNotes: text("substitution_notes").default("").notNull(),
    stockDeducted: boolean("stock_deducted").default(true).notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_orders_customer_created").on(table.customerId, table.createdAt),
    index("idx_orders_status").on(table.status),
    index("idx_orders_code").on(table.code),
    index("idx_orders_return_inspection").on(table.returnInspectionStatus),
    check("chk_orders_subtotal_nonneg", sql`${table.subtotalHalalas} >= 0`),
    check("chk_orders_discount_nonneg", sql`${table.discountAmount} >= 0`),
    check("chk_orders_total_nonneg", sql`${table.totalAmount} >= 0`),
    check("chk_orders_tax_nonneg", sql`${table.taxAmount} >= 0`),
    check("chk_orders_delivery_nonneg", sql`${table.deliveryFee} >= 0`),
    check(
      "chk_orders_cod_collected_nonneg",
      sql`${table.codCollectedAmount} IS NULL OR ${table.codCollectedAmount} >= 0`,
    ),
  ],
);

/**
 * 8. Order items — immutable line items locked at the server unit_price in halalas.
 */
export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    productName: varchar("product_name", { length: 200 }).default("").notNull(),
    unitLabel: varchar("unit_label", { length: 64 }).default("").notNull(),
    quantity: numeric("quantity", { precision: 10, scale: 3 }).notNull(),
    unitPrice: bigint("unit_price", { mode: "number" }).notNull(),
    finalWeight: numeric("final_weight", { precision: 10, scale: 3 }),
    substituteNote: text("substitute_note").default("").notNull(),
    customerApprovedSubstitution: boolean("customer_approved_substitution")
      .default(false)
      .notNull(),
  },
  (table) => [
    index("idx_order_items_order").on(table.orderId),
    check("chk_order_items_qty_positive", sql`${table.quantity} > 0`),
    check("chk_order_items_price_positive", sql`${table.unitPrice} > 0`),
  ],
);

/**
 * 9. Order status history — append-only audit trail for order lifecycle transitions.
 */
export const orderStatusHistory = pgTable(
  "order_status_history",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    status: varchar("status", { length: 32 }).notNull(),
    changedAt: timestamp("changed_at", { withTimezone: true }).defaultNow().notNull(),
    changedBy: uuid("changed_by").references(() => users.id, { onDelete: "set null" }),
  },
  (table) => [index("idx_order_status_history_order").on(table.orderId, table.changedAt)],
);

/**
 * 10. Audit logs — immutable security & business audit log.
 */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    action: varchar("action", { length: 100 }).notNull(),
    entity: varchar("entity", { length: 80 }).notNull(),
    entityId: varchar("entity_id", { length: 128 }).notNull(),
    oldValues: jsonb("old_values").$type<Record<string, unknown> | null>(),
    newValues: jsonb("new_values").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_audit_logs_entity").on(table.entity, table.entityId),
    index("idx_audit_logs_created").on(table.createdAt),
  ],
);

/**
 * 11. Promotions — storefront promotional campaigns managed by Admin/Sales.
 */
export const promotions = pgTable(
  "promotions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    title: varchar("title", { length: 120 }).notNull(),
    subtitle: text("subtitle").default("").notNull(),
    badge: varchar("badge", { length: 64 }).default("عرض").notNull(),
    image: text("image").default("").notNull(),
    discountPercent: integer("discount_percent").default(0).notNull(),
    startDate: date("start_date", { mode: "string" }),
    endDate: date("end_date", { mode: "string" }),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_promotions_active_created").on(table.isActive, table.createdAt),
    check(
      "chk_promotions_discount_range",
      sql`${table.discountPercent} >= 0 AND ${table.discountPercent} <= 100`,
    ),
  ],
);

/**
 * 12. Stock movements — immutable inventory ledger synced with orders & admin adjustments.
 */
export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    orderId: uuid("order_id").references(() => orders.id, { onDelete: "set null" }),
    type: varchar("type", { length: 32 }).notNull(),
    quantityChange: numeric("quantity_change", { precision: 10, scale: 3 }).notNull(),
    stockBefore: numeric("stock_before", { precision: 10, scale: 3 }),
    stockAfter: numeric("stock_after", { precision: 10, scale: 3 }),
    reason: text("reason").default("").notNull(),
    actor: varchar("actor", { length: 128 }).default("system").notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 128 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_stock_movements_product_created").on(table.productId, table.createdAt),
    index("idx_stock_movements_order").on(table.orderId),
  ],
);

/**
 * 13. Payment webhook events — server-side idempotency guard for Moyasar/Tap webhooks.
 */
export const paymentWebhookEvents = pgTable(
  "payment_webhook_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    provider: varchar("provider", { length: 32 }).notNull(),
    eventId: varchar("event_id", { length: 160 }).notNull(),
    orderId: uuid("order_id").references(() => orders.id, { onDelete: "set null" }),
    status: varchar("status", { length: 64 }).notNull(),
    payload: jsonb("payload")
      .$type<Record<string, unknown>>()
      .default(sql`'{}'::jsonb`)
      .notNull(),
    processedAt: timestamp("processed_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("uidx_payment_webhook_provider_event").on(table.provider, table.eventId),
    index("idx_payment_webhook_order").on(table.orderId),
  ],
);

/**
 * 14. Rate limits — shared PostgreSQL rate-limiting buckets across Serverless workers.
 */
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: varchar("key", { length: 192 }).primaryKey(),
    count: integer("count").default(1).notNull(),
    resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("idx_rate_limits_reset_at").on(table.resetAt),
    check("chk_rate_limits_count_positive", sql`${table.count} >= 1`),
  ],
);

/**
 * 15. Password reset tokens — single-use SHA-256 hashed recovery tokens (Resend flow).
 */
export const passwordResetTokens = pgTable(
  "password_reset_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 128 }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("uidx_password_reset_tokens_hash").on(table.tokenHash),
    index("idx_password_reset_tokens_user").on(table.userId),
    index("idx_password_reset_tokens_expires").on(table.expiresAt),
  ],
);

/* -------------------------------------------------------------------------- */
/* Drizzle Relations                                                          */
/* -------------------------------------------------------------------------- */

export const rolesRelations = relations(roles, ({ many }) => ({
  users: many(users),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  roleRecord: one(roles, { fields: [users.role], references: [roles.name] }),
  orders: many(orders),
  auditLogs: many(auditLogs),
  passwordResetTokens: many(passwordResetTokens),
}));

export const categoriesRelations = relations(categories, ({ one, many }) => ({
  parent: one(categories, {
    fields: [categories.parentId],
    references: [categories.id],
    relationName: "categoryHierarchy",
  }),
  children: many(categories, { relationName: "categoryHierarchy" }),
  products: many(products),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  category: one(categories, { fields: [products.categoryId], references: [categories.id] }),
  batches: many(inventoryBatches),
  orderItems: many(orderItems),
  stockMovements: many(stockMovements),
}));

export const inventoryBatchesRelations = relations(inventoryBatches, ({ one }) => ({
  product: one(products, { fields: [inventoryBatches.productId], references: [products.id] }),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  customer: one(users, { fields: [orders.customerId], references: [users.id] }),
  items: many(orderItems),
  statusHistory: many(orderStatusHistory),
  stockMovements: many(stockMovements),
  webhookEvents: many(paymentWebhookEvents),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
  product: one(products, { fields: [orderItems.productId], references: [products.id] }),
}));

export const orderStatusHistoryRelations = relations(orderStatusHistory, ({ one }) => ({
  order: one(orders, { fields: [orderStatusHistory.orderId], references: [orders.id] }),
  actor: one(users, { fields: [orderStatusHistory.changedBy], references: [users.id] }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  user: one(users, { fields: [auditLogs.userId], references: [users.id] }),
}));

export const stockMovementsRelations = relations(stockMovements, ({ one }) => ({
  product: one(products, { fields: [stockMovements.productId], references: [products.id] }),
  order: one(orders, { fields: [stockMovements.orderId], references: [orders.id] }),
}));

export const paymentWebhookEventsRelations = relations(paymentWebhookEvents, ({ one }) => ({
  order: one(orders, { fields: [paymentWebhookEvents.orderId], references: [orders.id] }),
}));

export const passwordResetTokensRelations = relations(passwordResetTokens, ({ one }) => ({
  user: one(users, { fields: [passwordResetTokens.userId], references: [users.id] }),
}));
