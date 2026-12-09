# FRESH — PostgreSQL Database Schema & Architecture Design

**Status:** **DESIGN ONLY (Phase 1)** — **NO database instance is currently provisioned or connected.**  
**Current Runtime Reality:** All entity reads/writes resolve to in-memory `src/lib/mockBase44.js` (seeded from `demoData.js`), while customer orders/cart/favorites/demo-user reside in browser `localStorage`.

### Critical Schema Defect Discovered in Current Repo
- `base44/entities/StoreSettings.jsonc` is **corrupted**: lines 1–74 contain an exact duplicate of `StockMovement.jsonc` (`"name": "StockMovement"`), leaving `StoreSettings` without a schema file on disk despite `server-fns.js` reading/writing `storeName`, `logo`, `phone`, `email`, `addressLine`, `openingHours`, `isOpen`, `minOrderHalalas`, `deliveryFeeHalalas`, and `freeDeliveryOverHalalas`.

---

## 1. Required Connection Configuration (Phase 2)

Do NOT commit credentials to Git or expose them with `VITE_*`. Server-only environment variables required in Phase 2:

```env
DATABASE_URL=postgresql://<user>:<password>@<host>:5432/fresh_prod?sslmode=require
DIRECT_URL=postgresql://<user>:<password>@<direct-host>:5432/fresh_prod?sslmode=require
REDIS_URL=rediss://<user>:<password>@<host>:6379
S3_ENDPOINT=https://<account>.r2.cloudflarestorage.com
S3_BUCKET=fresh-media
S3_ACCESS_KEY_ID=<server-secret>
S3_SECRET_ACCESS_KEY=<server-secret>
AUTH_JWT_SECRET=<server-secret>
PAYMENT_GATEWAY_SECRET_KEY=<server-secret>
PAYMENT_WEBHOOK_SECRET=<server-secret>
```

---

## 2. Core Design Principles

1. **Integer Money Only (`BIGINT` halalas):** `1 SAR = 100 halalas`. Zero floating-point currency columns.
2. **Weighted Produce Precision:** Quantities use `NUMERIC(10, 3)` (`CHECK (quantity > 0)`), supporting `0.5 kg`, `1.5 kg`, `piece`, `bundle`, `box`.
3. **Actual vs Reserved vs Available Stock:**
   - `actual_qty NUMERIC(12, 3) NOT NULL DEFAULT 0 CHECK (actual_qty >= 0)`
   - `reserved_qty NUMERIC(12, 3) NOT NULL DEFAULT 0 CHECK (reserved_qty >= 0 AND reserved_qty <= actual_qty)`
   - `available_qty NUMERIC(12, 3) GENERATED ALWAYS AS (actual_qty - reserved_qty) STORED`
4. **FIFO Batch & Expiry Safety:** `inventory_batches` ordered by `(expiry_date ASC NULLS LAST, received_at ASC)`. Expired batches (`expiry_date < CURRENT_DATE`) excluded from sellable available stock.
5. **Multi-Tenant / Branch / Warehouse Isolation:** Core operational tables carry `branch_id` and/or `warehouse_id` enforced by PostgreSQL **Row-Level Security (RLS)** via session context (`app.current_user_id`, `app.current_role`, `app.current_branch_ids`).
6. **Immutability:** `audit_logs`, `stock_movements`, `order_status_history`, `payments`, and `ai_run_logs` are append-only (`REVOKE UPDATE, DELETE` at DB role level).

---

## 3. Normalized PostgreSQL Schema (38 Tables)

### A. Identity, RBAC & Multi-Branch Tenancy (8 Tables)
1. **`users`**
   - `id UUID PK`, `email VARCHAR(255) UNIQUE`, `phone VARCHAR(20) UNIQUE`, `password_hash TEXT NOT NULL`, `full_name VARCHAR(120) NOT NULL`, `status VARCHAR(20) CHECK (status IN ('active','suspended','pending_verification','deleted'))`, `mfa_enabled BOOLEAN DEFAULT FALSE`, `mfa_secret_enc TEXT`, `preferred_locale VARCHAR(5) DEFAULT 'ar'`, `prefs JSONB DEFAULT '{}'`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`.
2. **`roles`**
   - `id UUID PK`, `code VARCHAR(40) UNIQUE NOT NULL` (`SUPER_ADMIN`, `BRANCH_MANAGER`, `OPERATIONS_MANAGER`, `INVENTORY_MANAGER`, `FINANCE_MANAGER`, `SUPPORT_AGENT`, `CONTENT_MANAGER`, `PURCHASING_MANAGER`, `DRIVER`, `CUSTOMER`), `name_ar VARCHAR(80)`, `name_en VARCHAR(80)`, `is_system BOOLEAN DEFAULT TRUE`.
3. **`permissions`**
   - `id UUID PK`, `module VARCHAR(50) NOT NULL`, `action VARCHAR(40) NOT NULL` (`read`, `create`, `update`, `delete`, `approve`, `refund`, `export`), `UNIQUE(module, action)`.
4. **`role_permissions`**
   - `role_id UUID FK -> roles(id) ON DELETE CASCADE`, `permission_id UUID FK -> permissions(id) ON DELETE CASCADE`, `PRIMARY KEY(role_id, permission_id)`.
5. **`branches`**
   - `id UUID PK`, `code VARCHAR(30) UNIQUE NOT NULL`, `name_ar VARCHAR(120)`, `name_en VARCHAR(120)`, `city VARCHAR(80)`, `is_active BOOLEAN DEFAULT TRUE`, `is_open BOOLEAN DEFAULT TRUE`, `opening_hours VARCHAR(120)`, `created_at TIMESTAMPTZ`.
6. **`user_roles`**
   - `id UUID PK`, `user_id UUID FK -> users(id) ON DELETE CASCADE`, `role_id UUID FK -> roles(id) ON DELETE CASCADE`, `branch_id UUID NULL FK -> branches(id) ON DELETE CASCADE` (`NULL` = global for `SUPER_ADMIN`), `assigned_by UUID FK -> users(id)`, `UNIQUE(user_id, role_id, branch_id)`.
7. **`sessions`**
   - `id UUID PK`, `user_id UUID FK -> users(id) ON DELETE CASCADE`, `refresh_token_hash TEXT UNIQUE NOT NULL`, `user_agent TEXT`, `ip_inet INET`, `expires_at TIMESTAMPTZ NOT NULL`, `revoked_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ`.
8. **`warehouses`**
   - `id UUID PK`, `branch_id UUID NOT NULL FK -> branches(id)`, `code VARCHAR(30) UNIQUE NOT NULL`, `name_ar VARCHAR(120)`, `name_en VARCHAR(120)`, `type VARCHAR(20) CHECK (type IN ('cold_storage','dry','dispatch'))`, `is_active BOOLEAN DEFAULT TRUE`.

### B. Customers & Addresses (2 Tables)
9. **`customers`**
   - `id UUID PK`, `user_id UUID UNIQUE NOT NULL FK -> users(id)`, `default_branch_id UUID FK -> branches(id)`, `loyalty_points INTEGER DEFAULT 0`, `total_orders INTEGER DEFAULT 0`, `lifetime_value_halalas BIGINT DEFAULT 0`, `notes TEXT`, `created_at TIMESTAMPTZ`.
10. **`customer_addresses`**
    - `id UUID PK`, `customer_id UUID NOT NULL FK -> customers(id) ON DELETE CASCADE`, `label VARCHAR(80)`, `city VARCHAR(80) NOT NULL`, `district VARCHAR(100)`, `street_details TEXT NOT NULL`, `building_no VARCHAR(30)`, `lat NUMERIC(9,6)`, `lng NUMERIC(9,6)`, `delivery_zone_id UUID FK -> delivery_zones(id)`, `is_default BOOLEAN DEFAULT FALSE`, `created_at TIMESTAMPTZ`.

### C. Catalog & Pricing (4 Tables)
11. **`categories`**
    - `id UUID PK`, `slug VARCHAR(40) UNIQUE NOT NULL`, `parent_id UUID NULL FK -> categories(id)`, `name_ar VARCHAR(80) NOT NULL`, `name_en VARCHAR(80)`, `emoji VARCHAR(16)`, `image_url TEXT`, `sort_order INTEGER DEFAULT 0`, `is_active BOOLEAN DEFAULT TRUE`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`.
12. **`products`**
    - `id UUID PK`, `sku VARCHAR(64) UNIQUE NOT NULL`, `barcode VARCHAR(64) UNIQUE`, `category_id UUID NOT NULL FK -> categories(id) ON DELETE RESTRICT`, `name_ar VARCHAR(120) NOT NULL`, `name_en VARCHAR(120)`, `description_ar TEXT`, `description_en TEXT`, `unit VARCHAR(20) CHECK (unit IN ('kg','piece','bundle','box'))`, `unit_label_ar VARCHAR(40)`, `unit_label_en VARCHAR(40)`, `qty_step NUMERIC(6,3) DEFAULT 1 CHECK (qty_step > 0)`, `min_qty NUMERIC(6,3) DEFAULT 1`, `base_price_halalas BIGINT NOT NULL CHECK (base_price_halalas > 0)`, `cost_price_halalas BIGINT NOT NULL DEFAULT 0 CHECK (cost_price_halalas >= 0)`, `vat_rate_bps INTEGER NOT NULL DEFAULT 1500` (15.00%), `origin_country VARCHAR(60)`, `brand VARCHAR(80)`, `tags TEXT[] DEFAULT '{}'`, `is_active BOOLEAN DEFAULT TRUE`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`.
13. **`product_images`**
    - `id UUID PK`, `product_id UUID NOT NULL FK -> products(id) ON DELETE CASCADE`, `storage_key TEXT NOT NULL`, `url TEXT NOT NULL`, `mime_type VARCHAR(40)`, `size_bytes INTEGER`, `sort_order INTEGER DEFAULT 0`, `is_primary BOOLEAN DEFAULT FALSE`.
14. **`product_branches`** (Branch-level overrides & cached stock summary)
    - `id UUID PK`, `product_id UUID NOT NULL FK -> products(id) ON DELETE CASCADE`, `branch_id UUID NOT NULL FK -> branches(id) ON DELETE CASCADE`, `override_price_halalas BIGINT NULL`, `is_available BOOLEAN DEFAULT TRUE`, `low_stock_threshold NUMERIC(10,3) DEFAULT 10`, `UNIQUE(product_id, branch_id)`.

### D. Inventory, Batches & Purchasing (5 Tables)
15. **`inventory_batches`**
    - `id UUID PK`, `warehouse_id UUID NOT NULL FK -> warehouses(id)`, `product_id UUID NOT NULL FK -> products(id)`, `batch_code VARCHAR(64) NOT NULL`, `supplier_id UUID NULL FK -> suppliers(id)`, `purchase_order_id UUID NULL FK -> purchase_orders(id)`, `actual_qty NUMERIC(12,3) NOT NULL CHECK (actual_qty >= 0)`, `reserved_qty NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (reserved_qty >= 0 AND reserved_qty <= actual_qty)`, `available_qty NUMERIC(12,3) GENERATED ALWAYS AS (actual_qty - reserved_qty) STORED`, `unit_cost_halalas BIGINT NOT NULL CHECK (unit_cost_halalas >= 0)`, `received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `expiry_date DATE`, `status VARCHAR(20) CHECK (status IN ('active','quarantined','expired','depleted'))`, `UNIQUE(warehouse_id, product_id, batch_code)`.
    - **Index:** `(warehouse_id, product_id, status, expiry_date, received_at)` for FIFO allocation.
16. **`stock_movements`**
    - `id UUID PK`, `warehouse_id UUID NOT NULL FK -> warehouses(id)`, `product_id UUID NOT NULL FK -> products(id)`, `batch_id UUID NULL FK -> inventory_batches(id)`, `order_id UUID NULL FK -> orders(id)`, `purchase_order_id UUID NULL FK -> purchase_orders(id)`, `movement_type VARCHAR(30) CHECK (movement_type IN ('purchase_receive','reserve','release','order_deduct','order_restore','admin_adjust','spoilage_waste','stocktake_variance','transfer_out','transfer_in'))`, `quantity_delta NUMERIC(12,3) NOT NULL`, `qty_before NUMERIC(12,3)`, `qty_after NUMERIC(12,3)`, `unit_cost_halalas BIGINT`, `reason TEXT`, `actor_id UUID FK -> users(id)`, `idempotency_key VARCHAR(120)`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
17. **`suppliers`**
    - `id UUID PK`, `code VARCHAR(30) UNIQUE NOT NULL`, `name_ar VARCHAR(140) NOT NULL`, `name_en VARCHAR(140)`, `contact_name VARCHAR(100)`, `phone VARCHAR(30)`, `email VARCHAR(120)`, `cr_number VARCHAR(40)`, `vat_number VARCHAR(40)`, `payment_terms_days INTEGER DEFAULT 0`, `is_active BOOLEAN DEFAULT TRUE`, `created_at TIMESTAMPTZ`.
18. **`purchase_orders`**
    - `id UUID PK`, `po_number VARCHAR(40) UNIQUE NOT NULL`, `branch_id UUID NOT NULL FK -> branches(id)`, `warehouse_id UUID NOT NULL FK -> warehouses(id)`, `supplier_id UUID NOT NULL FK -> suppliers(id)`, `status VARCHAR(20) CHECK (status IN ('draft','submitted','approved','partially_received','received','cancelled'))`, `subtotal_halalas BIGINT`, `vat_halalas BIGINT`, `total_halalas BIGINT`, `expected_at DATE`, `created_by UUID FK -> users(id)`, `approved_by UUID FK -> users(id)`, `created_at TIMESTAMPTZ`.
19. **`purchase_order_items`**
    - `id UUID PK`, `purchase_order_id UUID NOT NULL FK -> purchase_orders(id) ON DELETE CASCADE`, `product_id UUID NOT NULL FK -> products(id)`, `ordered_qty NUMERIC(12,3) NOT NULL CHECK (ordered_qty > 0)`, `received_qty NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (received_qty >= 0)`, `unit_cost_halalas BIGINT NOT NULL CHECK (unit_cost_halalas >= 0)`.

### E. Carts, Orders, Payments, Refunds, Invoices & Promotions (9 Tables)
20. **`carts`**
    - `id UUID PK`, `customer_id UUID NULL FK -> customers(id)`, `session_token_hash TEXT`, `branch_id UUID NOT NULL FK -> branches(id)`, `coupon_code VARCHAR(40)`, `expires_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`.
21. **`cart_items`**
    - `id UUID PK`, `cart_id UUID NOT NULL FK -> carts(id) ON DELETE CASCADE`, `product_id UUID NOT NULL FK -> products(id)`, `quantity NUMERIC(10,3) NOT NULL CHECK (quantity > 0)`, `UNIQUE(cart_id, product_id)`.
22. **`orders`**
    - `id UUID PK`, `order_code VARCHAR(30) UNIQUE NOT NULL`, `branch_id UUID NOT NULL FK -> branches(id)`, `warehouse_id UUID NOT NULL FK -> warehouses(id)`, `customer_id UUID NOT NULL FK -> customers(id)`, `status VARCHAR(30) CHECK (status IN ('PLACED','CONFIRMED','PICKING','READY','ASSIGNED_TO_DRIVER','OUT_FOR_DELIVERY','DELIVERED','CANCELLED','RETURNED','REFUNDED'))`, `payment_method VARCHAR(20) CHECK (payment_method IN ('cod','mada','card','apple_pay'))`, `payment_status VARCHAR(20) CHECK (payment_status IN ('unpaid','authorized','paid','partially_refunded','refunded','failed'))`, `subtotal_halalas BIGINT NOT NULL`, `discount_halalas BIGINT NOT NULL DEFAULT 0`, `delivery_fee_halalas BIGINT NOT NULL DEFAULT 0`, `vat_halalas BIGINT NOT NULL DEFAULT 0`, `total_halalas BIGINT NOT NULL CHECK (total_halalas >= 0)`, `refunded_halalas BIGINT NOT NULL DEFAULT 0 CHECK (refunded_halalas <= total_halalas)`, `coupon_id UUID NULL FK -> coupons(id)`, `delivery_zone_id UUID NULL FK -> delivery_zones(id)`, `address_snapshot JSONB NOT NULL`, `terms_version VARCHAR(20) NOT NULL`, `idempotency_key VARCHAR(120) UNIQUE NOT NULL`, `stock_reserved BOOLEAN DEFAULT FALSE`, `stock_deducted BOOLEAN DEFAULT FALSE`, `notes TEXT`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
23. **`order_items`**
    - `id UUID PK`, `order_id UUID NOT NULL FK -> orders(id) ON DELETE CASCADE`, `product_id UUID NOT NULL FK -> products(id)`, `batch_id UUID NULL FK -> inventory_batches(id)`, `product_name_snapshot VARCHAR(120) NOT NULL`, `unit_label_snapshot VARCHAR(40)`, `quantity NUMERIC(10,3) NOT NULL CHECK (quantity > 0)`, `unit_price_halalas BIGINT NOT NULL`, `unit_cost_halalas BIGINT NOT NULL DEFAULT 0`, `discount_halalas BIGINT NOT NULL DEFAULT 0`, `vat_halalas BIGINT NOT NULL DEFAULT 0`, `line_total_halalas BIGINT NOT NULL`.
24. **`order_status_history`**
    - `id UUID PK`, `order_id UUID NOT NULL FK -> orders(id) ON DELETE CASCADE`, `from_status VARCHAR(30)`, `to_status VARCHAR(30) NOT NULL`, `changed_by UUID FK -> users(id)`, `reason TEXT`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
25. **`payments`**
    - `id UUID PK`, `order_id UUID NOT NULL FK -> orders(id)`, `provider VARCHAR(30) NOT NULL` (`cod`, `moyasar`), `provider_payment_id VARCHAR(120) UNIQUE`, `amount_halalas BIGINT NOT NULL CHECK (amount_halalas > 0)`, `currency CHAR(3) DEFAULT 'SAR'`, `status VARCHAR(20) CHECK (status IN ('initiated','authorized','captured','failed','cancelled'))`, `raw_webhook_payload JSONB`, `created_at TIMESTAMPTZ`, `captured_at TIMESTAMPTZ`.
26. **`refunds`**
    - `id UUID PK`, `order_id UUID NOT NULL FK -> orders(id)`, `payment_id UUID NULL FK -> payments(id)`, `amount_halalas BIGINT NOT NULL CHECK (amount_halalas > 0)`, `reason TEXT NOT NULL`, `restock_items BOOLEAN DEFAULT FALSE`, `status VARCHAR(20) CHECK (status IN ('pending','approved','processed','failed'))`, `requested_by UUID FK -> users(id)`, `approved_by UUID FK -> users(id)`, `provider_refund_id VARCHAR(120)`, `created_at TIMESTAMPTZ`.
27. **`invoices`**
    - `id UUID PK`, `invoice_number VARCHAR(40) UNIQUE NOT NULL`, `order_id UUID UNIQUE NOT NULL FK -> orders(id)`, `seller_vat_number VARCHAR(40) NOT NULL`, `seller_cr_number VARCHAR(40) NOT NULL`, `subtotal_halalas BIGINT NOT NULL`, `vat_halalas BIGINT NOT NULL`, `total_halalas BIGINT NOT NULL`, `zatca_qr_tlv TEXT`, `pdf_storage_key TEXT`, `issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
28. **`coupons`**
    - `id UUID PK`, `code VARCHAR(40) UNIQUE NOT NULL`, `discount_type VARCHAR(20) CHECK (discount_type IN ('percent','fixed_halalas','free_delivery'))`, `discount_value INTEGER NOT NULL CHECK (discount_value >= 0)`, `max_discount_halalas BIGINT NULL`, `min_order_halalas BIGINT DEFAULT 0`, `max_total_uses INTEGER NULL`, `max_uses_per_customer INTEGER DEFAULT 1`, `current_uses INTEGER DEFAULT 0`, `stackable BOOLEAN DEFAULT FALSE`, `starts_at TIMESTAMPTZ`, `ends_at TIMESTAMPTZ`, `is_active BOOLEAN DEFAULT TRUE`.
29. **`coupon_usages`**
    - `id UUID PK`, `coupon_id UUID NOT NULL FK -> coupons(id)`, `customer_id UUID NOT NULL FK -> customers(id)`, `order_id UUID UNIQUE NOT NULL FK -> orders(id)`, `discount_applied_halalas BIGINT NOT NULL`, `used_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.

### F. Promotions, Delivery, Notifications, Compliance & Audit (7 Tables)
30. **`promotions`** (Hero/campaign banners + rule-linked discounts)
    - `id UUID PK`, `branch_id UUID NULL FK -> branches(id)`, `title_ar VARCHAR(100) NOT NULL`, `title_en VARCHAR(100)`, `subtitle_ar VARCHAR(220)`, `badge_ar VARCHAR(40)`, `image_url TEXT`, `discount_percent NUMERIC(5,2)`, `starts_at TIMESTAMPTZ`, `ends_at TIMESTAMPTZ`, `is_active BOOLEAN DEFAULT TRUE`.
31. **`delivery_zones`**
    - `id UUID PK`, `branch_id UUID NOT NULL FK -> branches(id)`, `name_ar VARCHAR(100) NOT NULL`, `name_en VARCHAR(100)`, `polygon_geojson JSONB`, `delivery_fee_halalas BIGINT NOT NULL CHECK (delivery_fee_halalas >= 0)`, `free_over_halalas BIGINT NOT NULL DEFAULT 0`, `min_order_halalas BIGINT NOT NULL DEFAULT 0`, `eta_minutes INTEGER DEFAULT 60`, `is_active BOOLEAN DEFAULT TRUE`.
32. **`drivers`**
    - `id UUID PK`, `user_id UUID UNIQUE NOT NULL FK -> users(id)`, `branch_id UUID NOT NULL FK -> branches(id)`, `vehicle_type VARCHAR(40)`, `vehicle_plate VARCHAR(30)`, `status VARCHAR(20) CHECK (status IN ('available','on_delivery','offline','suspended'))`, `is_active BOOLEAN DEFAULT TRUE`.
33. **`delivery_assignments`**
    - `id UUID PK`, `order_id UUID UNIQUE NOT NULL FK -> orders(id)`, `driver_id UUID NOT NULL FK -> drivers(id)`, `assigned_by UUID FK -> users(id)`, `status VARCHAR(20) CHECK (status IN ('assigned','picked_up','arrived','delivered','failed'))`, `failure_reason TEXT`, `proof_photo_key TEXT`, `assigned_at TIMESTAMPTZ`, `delivered_at TIMESTAMPTZ`.
34. **`notifications`**
    - `id UUID PK`, `user_id UUID NOT NULL FK -> users(id)`, `channel VARCHAR(20) CHECK (channel IN ('in_app','email','sms','push'))`, `category VARCHAR(30)` (`order_update`, `low_stock`, `expiry`, `promo`, `system`), `title_ar VARCHAR(150)`, `title_en VARCHAR(150)`, `body_ar TEXT`, `body_en TEXT`, `ref_type VARCHAR(40)`, `ref_id UUID`, `is_read BOOLEAN DEFAULT FALSE`, `sent_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
35. **`audit_logs`**
    - `id UUID PK`, `actor_user_id UUID NULL FK -> users(id)`, `actor_type VARCHAR(20) CHECK (actor_type IN ('human','system','ai_approved'))`, `branch_id UUID NULL`, `action VARCHAR(80) NOT NULL`, `entity_type VARCHAR(60) NOT NULL`, `entity_id TEXT NOT NULL`, `before_state JSONB`, `after_state JSONB`, `ip_inet INET`, `request_id VARCHAR(64)`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
36. **`legal_pages` & `complaints` & `store_settings` (3 Config/Compliance Tables -> Total 38)**
    - `legal_pages`: `id UUID PK`, `slug VARCHAR(40) UNIQUE` (`about`,`terms`,`privacy`,`shipping`,`returns`,`cancellation`,`contact`,`faq`), `title_ar`, `title_en`, `body_ar TEXT`, `body_en TEXT`, `version VARCHAR(20) NOT NULL`, `published_at TIMESTAMPTZ`, `updated_by UUID FK -> users(id)`.
    - `complaints`: `id UUID PK`, `customer_id UUID FK -> customers(id)`, `order_id UUID NULL FK -> orders(id)`, `subject VARCHAR(160)`, `message TEXT`, `status VARCHAR(20) CHECK (status IN ('open','in_progress','resolved','closed'))`, `assigned_to UUID FK -> users(id)`, `resolution_notes TEXT`, `created_at TIMESTAMPTZ`.
    - `store_settings`: `id UUID PK`, `branch_id UUID NULL UNIQUE FK -> branches(id)`, `store_name_ar VARCHAR(80)`, `store_name_en VARCHAR(80)`, `legal_entity_name VARCHAR(160)`, `cr_number VARCHAR(40)`, `vat_number VARCHAR(40)`, `vat_rate_bps INTEGER DEFAULT 1500`, `prices_include_vat BOOLEAN DEFAULT TRUE`, `logo_url TEXT`, `phone VARCHAR(40)`, `email VARCHAR(120)`, `address_line TEXT`, `opening_hours VARCHAR(120)`, `is_open BOOLEAN DEFAULT TRUE`, `min_order_halalas BIGINT DEFAULT 2000`, `delivery_fee_halalas BIGINT DEFAULT 1500`, `free_delivery_over_halalas BIGINT DEFAULT 10000`, `enabled_payment_methods TEXT[] DEFAULT '{cod}'`, `updated_by UUID FK -> users(id)`, `updated_at TIMESTAMPTZ`.

### G. Supervised AI Staff Infrastructure (4 Tables — Phase 8 Ready)
37. **`ai_employees`**: `id`, `code`, `name_ar`, `name_en`, `role_scope`, `system_prompt`, `allowed_tools TEXT[]`, `monthly_budget_halalas`, `is_enabled BOOLEAN DEFAULT FALSE`, `paused_until TIMESTAMPTZ`.
38. **`ai_tasks`** + **`ai_suggestions`** + **`ai_run_logs`** (separated clearly so AI can only read via allowlisted tools and propose `ai_suggestions`; execution happens only after `approved_by` human verification via normal validated service functions).

---

## 4. Order State Machine (11 States)

```
PLACED ──> CONFIRMED ──> PICKING ──> READY ──> ASSIGNED_TO_DRIVER ──> OUT_FOR_DELIVERY ──> DELIVERED
  │           │            │          │               │                     │                  │
  └───────────┴────────────┴──────────┴───────────────┴─────────────────────┴──> CANCELLED     └──> RETURNED ──> REFUNDED
```
- **Terminal Lock:** `CANCELLED` and `REFUNDED` are immutable terminal states.
- **Stock Rule:** `PLACED` creates stock reservation (`reserved_qty += qty`); `PICKING`/`CONFIRMED` deducts from FIFO `inventory_batches`; `CANCELLED` releases reservation or restores stock (`stock_deducted = false`) **at most once** inside a PostgreSQL transaction.
