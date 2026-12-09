# FRESH — Migration & Readiness Status (Phase 1 Complete)

**Date:** 2026-12-08  
**Current Phase:** **Phase 1 — Audit & Foundation COMPLETE (Stopped for User Review)**  
**Production Readiness Verdict:** **NOT PRODUCTION READY / NOT COMMERCIAL BETA READY**

---

## 1. Phase 1 Deliverables Completed

1. **Application Boot & Runtime Fixes (Completed):**
   - Pinned `@tanstack/react-router@1.170.0`, `@tanstack/react-start@1.168.0`, `@tanstack/react-router-ssr-query@1.167.3` (resolving `isDehydrated` and `hydrate mutations` SSR errors).
   - Updated `package.json` (`dev` on port 3000) and `vite.config.js` (`host: 0.0.0.0`, `allowedHosts: true`).
   - Restored 14 missing `src/components/ui/*.jsx` primitives, `DefaultCatchBoundary.jsx`, `NotFound.jsx`, and `PromoCarousel` export.
   - Updated `server-fns.js` (`.validator` -> `.inputValidator`), added `mockBase44.js`, and guarded `auth-middleware.js` + `base44Client.js` for standalone preview compatibility.
2. **Full Repository & Security Audit (Completed):**
   - Inspected all routes (34), components (50+), lib modules (30+), entity schemas (7), test suites (9), and previous audit reports (`docs/audits/*`, `src/docs/audits/*`).
   - Discovered critical `StoreSettings.jsonc` schema corruption, `listCategories` missing `slug` in `fields`, `CategoryInput` stripping `slug`, `getStoreSettings` returning `updatedBy`, `placeOrder` missing `isOpen` & expiry & customer ownership checks, and split customer/admin auth.
3. **Architecture, Database, Security & ERP Design Docs Created:**
   - `docs/architecture/SYSTEM_ARCHITECTURE.md`
   - `docs/architecture/BASE44_MIGRATION_MAP.md`
   - `docs/database/DATABASE_SCHEMA.md`
   - `docs/security/SECURITY_14_LAYERS.md`
   - `docs/admin/ADMIN_DASHBOARD_SPEC.md`
   - `docs/performance/PERFORMANCE_REPORT.md`
   - `docs/testing/TEST_RESULTS.md`
   - `docs/migration/MIGRATION_STATUS.md`

---

## 2. Detailed Phase 2 Plan (Awaiting Approval Before Execution)

### Phase 2A — Real Database & Core Fixes (Foundation Cutover)
1. Provision real **PostgreSQL** connection + **Drizzle ORM** schema (`38` tables from `DATABASE_SCHEMA.md`) + migrations + RLS session context (`SET LOCAL`).
2. Fix `StoreSettings.jsonc` defect (or retire JSONC in favor of SQL migrations), fix `listCategories` (`fields` + `slug`), `CategoryInput` (`slug`), `adminDeleteCategory` relational guard, and `getStoreSettings` (strip `updatedBy`).
3. Enforce `isOpen`, non-expired batches, `UNIQUE(idempotency_key)`, and `FOR UPDATE` atomic stock reservation (`actual_qty` / `reserved_qty` / `available_qty`) in PostgreSQL.

### Phase 2B — Unified Auth, 10-Role RBAC, ABAC & Edge Security
1. Retire `DemoAuthProvider` (`localStorage`) and Base44 auth stubs.
2. Implement server-side `httpOnly` cookie session + Argon2id password hashing + OTP/verification + MFA for staff + `requirePermission(module, action)` across 10 roles + branch/owner ABAC.
3. Add HTTP security headers (CSP, HSTS, X-Frame-Options) and Redis/sliding-window rate limiting on login, OTP, and `placeOrder`.

### Phase 2C — Storefront Completeness, Legal Compliance & Real Checkout
1. Customer address book (`customer_addresses`), server-backed "My Orders" + invoice PDF/ZATCA QR + real notifications.
2. Promotions discount engine + coupons (`coupons`, `coupon_usages`) + VAT 15% + COD & Moyasar/Mada/Apple Pay integration with HMAC webhook verification.
3. Legal/PDPL pages (`/about`, `/terms`, `/privacy`, `/shipping`, `/returns`, `/contact`, `/faq`, `/complaints`) + CR/VAT merchant info + checkout terms consent versioning.
4. Bilingual Arabic (RTL) + English (LTR) switcher and re-enabled SSR for public storefront routes.

### Phase 2D — Admin ERP Modules, Media Uploads, Reports & AI Staff
1. S3/R2 pre-signed product image upload pipeline (`ImageUploader`, MIME/magic-bytes <= 5 MB, WebP, multi-image gallery).
2. Admin modules: Inventory adjustments, Batches/FIFO, Waste/Spoilage, Suppliers & Purchase Orders, Delivery Zones & Drivers, Customers & Complaints, Refunds, Financial/Operational Reports + CSV/XLSX/PDF export, Immutable `AuditLog`.
3. Supervised AI Staff (`ai_employees`, `ai_tasks`, `ai_suggestions`, `ai_run_logs` — human approval required before any mutation).
4. Performance cleanup: remove unused heavy packages from `package.json`, add `lazy()` splitting, cursor pagination, skeletons on all routes, and automated Playwright/integration/RLS/concurrency test suites.
