# Launch Audit Walkthrough — FRESH E-Commerce (`walkthrough.md`)

**Date:** 2026-12-24  
**Scope:** End-to-end engineering, security, testing, and launch-readiness audit of **FRESH** in the local workspace (`React 19`, `TanStack Start`, `Drizzle ORM`, `PostgreSQL/Supabase`, `Nitro/Vercel`).

---

## 1. Key Code Changes Completed

1. **Order Lifecycle & Perishable Return Inspection (`src/lib/adminValidation.js`, `src/lib/orderHelpers.js`, `src/lib/server/pgStore.server.ts`, `src/lib/server-fns.js`, `src/components/admin/AdminUi.jsx`, `src/components/fresh/StatusPill.jsx`, `src/components/admin/screens/OrdersScreen.jsx`, `src/components/admin/screens/OrderDetailScreen.jsx`):**
   - Extended `ORDER_STATUSES` backward-compatibly with `"needs_review"`, `"ready_for_delivery"`, `"failed_delivery"`, and `"returned"` alongside `"placed"` initial status.
   - Enforced strict **non-auto-restock** for perishable fresh produce returns: setting `status = "returned"` moves `returnInspectionStatus` to `"inspection_pending"` and keeps `stockDeducted = true`. Only `cancelled` orders auto-restore pre-delivery stock once.
   - Added 4-stage return inspection pipeline (`returned` → `inspection_pending` → `restock_approved` / `damaged`) via `adminInspectReturnedOrder` & `pgAdminInspectReturnedOrder` gated by `PERMISSIONS.INVENTORY_MANAGE`, using `FOR UPDATE` row locking and single-use restoration guards.
2. **COD Collection Tracking & Order Detail UI (`src/lib/db/schema.ts`, `drizzle/0005_return_inspection_and_cod_tracking.sql`, `SUPABASE_CHANGES.sql`, `src/lib/server/pgStore.server.ts`, `src/lib/server-fns.js`, `src/components/admin/screens/OrderDetailScreen.jsx`):**
   - Added `codCollectedBy`, `codCollectedAt`, `codCollectedAmount`, `returnInspectionStatus`, `returnInspectedBy`, `returnInspectedAt`, and `returnInspectionNotes` to `orders`.
   - Implemented `pgAdminRecordCodCollection` and `adminRecordCodCollection` with `FOR UPDATE` locking, cash-only & non-cancelled/non-returned checks, exact `totalAmount` verification, collector + timestamp recording, idempotency, and `COD_PAYMENT_COLLECTED` audit log entries.
3. **Payment Webhook Hardening (`src/routes/api/webhooks.tap.js`, `src/routes/api/webhooks.moyasar.js`, `src/lib/server/pgStore.server.ts`, `src/lib/localStore.js`):**
   - Added `FOR UPDATE` locking on webhook order updates, strict `SAR` currency and exact halalas amount verification (`PAYMENT_WEBHOOK_MISMATCH` audit log + `{ mismatch: true }`), and anti-downgrade protection preventing settled `paid`/`CAPTURED` orders from reverting on stale/failed callbacks (while permitting `refunded`/`void`).
4. **Checkout Rate Limits, Health Diagnostics & Storefront Consistency (`src/lib/server-fns.js`, `src/components/admin/screens/AdminHealthScreen.jsx`, `src/routes/_fresh.jsx`, `src/routes/_fresh/*.jsx`, `src/components/fresh/AppLayout.jsx`, `src/components/fresh/AppFooter.jsx`):**
   - Added IP rate limit (`order_place`) on `placeOrder`, real server-validated `submitContactMessage` (`Zod` + `consumeAuthRateLimit` + `CONTACT_MESSAGE_SUBMITTED` audit log), and `/admin/health` diagnostics for `rateLimiterMode` and migration `0005`.
   - Wired `storeSettingsQueryOptions()` and `DELIVERY_SLOTS` across `_fresh.jsx`, `AppFooter.jsx`, `shipping-policy.jsx`, `contact.jsx`, `terms.jsx`, `privacy.jsx`, `returns.jsx`, and `about.jsx`; replaced `support@fresh.demo` with `care@fresh.sa`.
5. **TypeScript, Env Templates & Architecture Docs (`src/lib/server/pgStore.server.ts`, `.env.production.example`, `env.production.template`, `POST_DEPLOYMENT_READINESS.md`):**
   - Fixed strict TypeScript error in `buildOrderTimeline` (`entries` nullable `at: string | null`).
   - Removed hardcoded Supabase project reference and unrelated branding; added `.env.production.example`, `SUPABASE_CHANGES.sql`, and `POST_DEPLOYMENT_READINESS.md`.

---

## 2. Verification Summary

- **`npm test` (`vitest run`):** **24/24 files passed**, **219 passed**, **1 skipped** (live Supabase Storage upload skipped without `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY`).
- **`npx tsc --noEmit`:** **Passed** (exit code `0`).
- **`eslint . --quiet` (`lint_applet`):** **Passed** (0 errors).
- **`vite build` (`compile_applet`):** **Passed**.
- **Live HTTP Smoke Checks (`curl` on `http://127.0.0.1:3000`):** `200 OK` on `/`, `/checkout`, `/admin/health`, `/api/admin/setup`, and `307` auth redirect on `/admin/orders`; `503 PAYMENT_DISABLED_KYC` on `POST /api/webhooks/moyasar` and `/api/webhooks/tap` with `0` secret/marker leaks.

---

# Security Summary

- **Auth, RBAC & Sessions:** `HttpOnly`, `SameSite=Lax` HMAC-SHA256 cookies require `SESSION_SECRET >= 32` chars in production; live DB `is_active` and `role` verification with 60s cache + immediate invalidation; 13 roles & 12 permissions enforced inside server functions and API routes (`adminInspectReturnedOrder` requires `PERMISSIONS.INVENTORY_MANAGE`; `adminRecordCodCollection` requires `ORDERS_MANAGE | FINANCE_VIEW | DELIVERY_MANAGE`).
- **Checkout & Inventory Integrity:** Prices, discounts, VAT, fees, and minimums are computed server-side from `products` & `store_settings`; `placeOrderSecure` orders locks deterministically and rejects expired FEFO batches; perishable returns enter `inspection_pending` without auto-restock until approved once by warehouse staff.
- **Distributed Rate Limiting & Migration Safety:** `consumeDistributedRateLimit` enforces atomic PostgreSQL `INSERT ... ON CONFLICT DO UPDATE` buckets across serverless instances; all 6 Drizzle migrations (`0000`–`0005`) and `SUPABASE_CHANGES.sql` are strictly additive with strict RLS (`anon` and `authenticated` revoked).
- **COD, Webhooks & Dependencies:** `PAYMENT_ENABLED=false` fails closed (`503`). HMAC signatures, idempotency (`payment_webhook_events`), exact halalas/SAR reconciliation, and anti-downgrade guards protect settlement state. `bun audit` reported `0` high/critical advisories and `1` moderate dev-only `esbuild@0.18.20` advisory via `drizzle-kit` CLI (`GHSA-67mh-4wv8-2f99`), absent from production Nitro/Vercel runtime bundles.

## PoC Verification

| Boundary / Attack Vector | Verification Method | Result |
|---|---|---|
| Client-tampered `totalHalalas` / `deliveryFeeHalalas` / `status` | `checkoutSecurity.test.js` & `productionLaunchAudit.test.js` | Server computes totals from DB prices & `store_settings`; forces initial status `"placed"`. |
| Auto-restock of spoiled returned fresh produce / duplicate return approval | `postImplementationVerification.test.js` | `returned` enters `inspection_pending` (`stockDeducted=true`, `stockActual` unchanged); `damaged` keeps stock at `0` change; second inspection blocked (`400 RETURN_ALREADY_INSPECTED`); unauthorized roles lack `INVENTORY_MANAGE`. |
| Unauthorized RBAC upload / return inspection / COD collection | `integrationChecks.test.js`, `dbAuthRbacIntegration.test.js`, `postImplementationVerification.test.js` | Rejected with `403` / `hasPermission === false`; customer/viewer cannot inspect returns or confirm COD. |
| Deactivated user session reuse | `integrationChecks.test.js` (`/api/auth/me` after `isActive=false`) | Immediately rejected with HTTP `401`. |
| Disabled payment webhook (`PAYMENT_ENABLED=false`) | `productionLaunchAudit.test.js` + live `curl POST` on port 3000 | Returns HTTP `503 PAYMENT_DISABLED_KYC`. |
| Tap & Moyasar forged signatures / amount/USD mismatches / stale `failed` downgrades | `productionLaunchAudit.test.js` & `postImplementationVerification.test.js` | Invalid signature returns `401`; mismatch sets `mismatch: true, orderUpdated: false`; duplicate returns `duplicate: true`; settled `paid`/`CAPTURED` ignores late `failed` while allowing `refunded`. |
| Distributed rate limiting & non-destructive SQL migrations | `postImplementationVerification.test.js` | Atomic PG `INSERT..ON CONFLICT` blocks post-limit calls; `0000`–`0005` + `SUPABASE_CHANGES.sql` active DDL contain zero `DROP`/`TRUNCATE`/`DELETE`. |
