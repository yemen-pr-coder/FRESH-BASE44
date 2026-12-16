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
 * 3. Store settings — singleton operational & tax configuration.
 *    delivery_fee is stored in integer halalas (1 SAR = 100 halalas).
 */
export const storeSettings = pgTable(
  "store_settings",
  {
    id: integer("id").default(1).primaryKey(),
    isOpen: boolean("is_open").default(true).notNull(),
    vatRate: numeric("vat_rate", { precision: 5, scale: 4 }).default("0.1500").notNull(),
    deliveryFee: bigint("delivery_fee", { mode: "number" }).default(1500).notNull(),
    currency: varchar("currency", { length: 3 }).default("SAR").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check("chk_store_settings_singleton", sql`${table.id} = 1`),
    check("chk_store_settings_vat_range", sql`${table.vatRate} >= 0 AND ${table.vatRate} <= 1`),
    check("chk_store_settings_delivery_nonneg", sql`${table.deliveryFee} >= 0`),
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
    parentId: uuid("parent_id").references((): AnyPgColumn => categories.id, {
      onDelete: "set null",
    }),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("idx_categories_parent_active").on(table.parentId, table.isActive)],
);

/**
 * 5. Products — fresh produce catalog with halalas pricing and computed stock_available.
 */
export const products = pgTable(
  "products",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 200 }).notNull(),
    description: text("description"),
    priceInHalalas: bigint("price_in_halalas", { mode: "number" }).notNull(),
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
    check("chk_products_price_positive", sql`${table.priceInHalalas} > 0`),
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
 * 7. Orders — server-priced customer orders with DB-enforced idempotency_key.
 *    All monetary fields (total_amount, tax_amount, delivery_fee) are integer halalas.
 */
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    status: varchar("status", { length: 32 }).default("placed").notNull(),
    totalAmount: bigint("total_amount", { mode: "number" }).notNull(),
    taxAmount: bigint("tax_amount", { mode: "number" }).notNull(),
    deliveryFee: bigint("delivery_fee", { mode: "number" }).notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_orders_customer_created").on(table.customerId, table.createdAt),
    index("idx_orders_status").on(table.status),
    check("chk_orders_total_nonneg", sql`${table.totalAmount} >= 0`),
    check("chk_orders_tax_nonneg", sql`${table.taxAmount} >= 0`),
    check("chk_orders_delivery_nonneg", sql`${table.deliveryFee} >= 0`),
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
    quantity: numeric("quantity", { precision: 10, scale: 3 }).notNull(),
    unitPrice: bigint("unit_price", { mode: "number" }).notNull(),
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
}));

export const inventoryBatchesRelations = relations(inventoryBatches, ({ one }) => ({
  product: one(products, { fields: [inventoryBatches.productId], references: [products.id] }),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  customer: one(users, { fields: [orders.customerId], references: [users.id] }),
  items: many(orderItems),
  statusHistory: many(orderStatusHistory),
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
