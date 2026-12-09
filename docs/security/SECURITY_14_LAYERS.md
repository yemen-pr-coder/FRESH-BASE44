# FRESH — 14-Layer Security Audit Report (Phase 1 Baseline)

**Audit Date:** 2026-12-08  
**Standard:** Strict evidence-only assessment. No layer may be marked `CERTIFIED` without passing runtime, DB/RLS, and negative security tests.

| Status Vocabulary | Meaning |
|---|---|
| `CERTIFIED` | Verified in runtime + DB + automated negative tests |
| `PARTIAL` | Partially implemented or verified only statically/unit-level; gaps remain |
| `MISSING` | Not implemented in codebase |
| `FAILED` | Actively broken or bypassed |
| `BLOCKED` | Cannot verify due to missing DB/runtime dependency |

---

## Summary Table

| # | Security Layer | Status | Primary Gap |
|---|---|---|---|
| 1 | Edge & Network Security (Headers, CSP, HTTPS, HSTS) | `MISSING` | No CSP/HSTS/X-Frame-Options/Referrer-Policy headers configured |
| 2 | Authentication & Session Management | `PARTIAL` | Admin uses Base44 token (`localStorage`); Customers use passwordless `DemoAuthProvider` (`FAILED` for prod) |
| 3 | RBAC (Role-Based Access Control) | `PARTIAL` | Binary `admin` vs `user` only; 10-role ERP matrix missing; `/admin` unreachable in standalone mode |
| 4 | ABAC (Ownership, Branch, Context Rules) | `MISSING` | No `customer_id`, `branch_id`, or ownership checks on orders/addresses |
| 5 | Database RLS & Data Isolation | `PARTIAL` | Static JSONC RLS defined on 6 entities (`Order.create` fixed), but `StoreSettings.jsonc` corrupted & `mockBase44.js` enforces 0 RLS |
| 6 | Input Validation & Sanitization | `PARTIAL` | Zod present on server fns, but `CategoryInput` strips `slug` and `validateOrder` is dead code |
| 7 | Business Logic & Financial Integrity | `PARTIAL` | Unit-tested server pricing/fee/min-order (`16/16`), but missing VAT, coupons, `isOpen`, expiry lock, and real `idempotencyKey` unique index |
| 8 | Payment & Webhook Security | `MISSING` | No payment gateway, no webhook HMAC signature verification, no refund authorization |
| 9 | File & Upload Security | `MISSING` | No upload flow exists (`0` file inputs / storage handlers) |
| 10 | API Security (CORS, CSRF, Rate Limiting) | `PARTIAL` | No rate limiting on public `placeOrder` or auth endpoints; CSRF mitigated by token headers on Base44 only |
| 11 | Database & Infrastructure Security | `MISSING` | No PostgreSQL DB connected (`mockBase44` in memory; `asServiceRole` aliases regular client) |
| 12 | Secrets, Config & Supply-Chain Hygiene | `PARTIAL` | `0` hardcoded secrets in `src/` (verified by grep); `.env.example` clean; unused heavy deps in `package.json` |
| 13 | Audit Logging & Non-Repudiation | `PARTIAL` | `StockMovement` exists for orders, but zero `AuditLog` for product/price/category/settings/role mutations |
| 14 | Observability, Backups & Incident Response | `MISSING` | No structured logging, alerting, health/readiness DB probes, or backup/restore drills |

---

## Detailed Layer-by-Layer Breakdown

### Layer 1: Edge & Transport Security (`MISSING`)
- **Affected Files:** `src/start.js`, `wrangler.jsonc`, `src/routes/__root.jsx`
- **Current Implementation:** Default Vite / Cloudflare headers only (`Vary: Origin`, `content-type`). No `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options`, or `Permissions-Policy`.
- **Tests / Results:** `curl -s -i http://localhost:3000/admin` shows absence of security headers.
- **Residual Risks:** Clickjacking, XSS amplification without CSP.
- **Phase 2 Plan:** Add edge security middleware in `src/start.js` with strict nonce/hash CSP, HSTS, and frame guards.

### Layer 2: Authentication & Session Management (`PARTIAL` — Customer Auth `FAILED`)
- **Affected Files:** `src/lib/AuthContext.jsx`, `src/lib/demoAuthContext.jsx`, `src/routes/login.jsx`, `src/routes/register.jsx`, `src/routes/forgot-password.jsx`, `src/routes/reset-password.jsx`, `src/api/base44Client.js`, `src/components/auth/*`
- **Current Implementation:**
  - Customer `/login` (`src/routes/login.jsx:15-29`) and `/register` (`src/routes/register.jsx:15-30`) call `useDemoAuth()`, storing `{ name, email, demo: true }` in `localStorage` without password verification.
  - `forgot-password.jsx` and `reset-password.jsx` mount Base44 English `ForgotPasswordPage` / `ResetPasswordPage`, disconnected from `DemoAuthProvider`.
  - Tokens for Base44 are stored in `localStorage` (`app-params.js`, `base44Client.js`), vulnerable to XSS exfiltration vs `httpOnly; Secure; SameSite=Lax` cookies.
- **Tests / Results:** Code inspection confirms zero server session creation on customer login.
- **Phase 2 Plan:** Unified PostgreSQL auth service with Argon2id/scrypt hashing, `httpOnly` cookie + short-lived access session, verified OTP/email/phone, and lockout/MFA for staff.

### Layer 3: RBAC (`PARTIAL`)
- **Affected Files:** `src/lib/auth-middleware.js:77-88`, `src/lib/adminGate.jsx`, `src/lib/server-fns.js`
- **Current Implementation:** All 18 `admin*` server functions carry `.middleware([requireAdmin])`. `requireAdmin` enforces `401` when unauthenticated and `403` when `user.role !== "admin"`.
- **Tests / Results:** Live HTTP probe `GET /_serverFn/adminDashboardStats` without auth returned **HTTP 401**. No automated test exists for `403` non-admin or granular permissions.
- **Residual Risks:** Only binary `admin`/`user` exists; a content editor or warehouse clerk cannot be restricted from refunds or store settings. In standalone mode, `mockBase44.auth.me()` throws 401 so admin access is unusable locally.
- **Phase 2 Plan:** Implement 10-role RBAC matrix (`requirePermission(module, action)`).

### Layer 4: ABAC (`MISSING`)
- **Affected Files:** `src/lib/server-fns.js`, `src/routes/_fresh/orders.index.jsx`, `orders.$orderId.jsx`, `checkout.jsx`
- **Current Implementation:** `Order` has no `customerId` or `branchId`. Customer orders are stored in client `localStorage` (`fresh_orders_v1`).
- **Residual Risks:** Cross-customer order read/write isolation cannot be enforced at DB/API layer yet; multi-branch isolation does not exist.
- **Phase 2 Plan:** Enforce `customer_id = session.user.customerId` on customer reads, `branch_id IN session.branchIds` for branch staff, and `driver_id = session.driverId` for couriers.

### Layer 5: Database RLS & Data Isolation (`PARTIAL`)
- **Affected Files:** `base44/entities/*.jsonc`, `src/lib/mockBase44.js`
- **Current Implementation:**
  - `Order.jsonc:112-133` updated in 7D so `read/create/update/delete` all require `role: admin`.
  - `Product`, `Category`, `Promotion`: open `read`, admin-only writes.
  - `StockMovement`: admin-only read & writes.
  - **CRITICAL:** `StoreSettings.jsonc` is overwritten with a duplicate of `StockMovement.jsonc`, and `mockBase44.js` enforces **0 RLS checks**.
- **Tests / Results:** Static inspection only (`0` live DB/RLS negative tests executed).
- **Phase 2 Plan:** Native PostgreSQL RLS (`ENABLE ROW LEVEL SECURITY`) with per-request `SET LOCAL` session context and automated RLS negative tests.

### Layer 6: Input Validation & Sanitization (`PARTIAL`)
- **Affected Files:** `src/lib/server-fns.js`, `src/lib/adminValidation.js`
- **Current Implementation:** Zod validates inputs on server functions; React escapes JSX cleanly (`grep dangerouslySetInnerHTML` = 0 hits).
- **Defects:**
  - `CategoryInput` (`server-fns.js:412`) omits `slug`.
  - `adminDeleteCategory` (`server-fns.js:441`) lacks server-side relational integrity check.
  - `validateOrder` (`adminValidation.js:91`) is imported in `server-fns.js:7` but unused.
  - `paymentMethodId` is an arbitrary string (`z.string().max(40)`) rather than an enum.
- **Tests / Results:** `adminValidation.test.js` (24/24) passes in unit suite.

### Layer 7: Business Logic & Financial Integrity (`PARTIAL`)
- **Affected Files:** `src/lib/server-fns.js:168-292`, `src/lib/inventory.js`, `src/lib/storeRules.js`, `src/lib/money.js`
- **What Works (Verified by Unit Tests):** Integer halalas (`money.js` 18/18), cart rules (`cartUtils.js` 17/17), server price recomputation + min-order + server delivery fee (`checkoutSecurity.test.js` 16/16), stock deduction/restore guards (`inventory.test.js` 15/15).
- **Gaps:**
  - `placeOrder` does NOT enforce `settings.isOpen === false`.
  - `placeOrder` does NOT block expired products (`expiryDate < today`).
  - `idempotencyKey` race window exists (pre-filter without DB `UNIQUE` constraint).
  - No VAT (15%), no coupon/promotion discount engine, no reservation vs actual stock.
- **Tests / Results:** Unit logic passes (66 tests), **DB concurrency & compensation tests (`#9`, `#10`) = NOT EXECUTED / BLOCKED (no DB)**.

### Layer 8: Payment & Webhook Security (`MISSING`)
- **Affected Files:** `src/routes/_fresh/checkout.payment.jsx`, `src/lib/demoData.js` (`PAYMENT_METHODS`)
- **Current Implementation:** Explicit notice: *"لا تتم معالجة أي دفع إلكتروني في هذا الإصدار"*. `@stripe/*` packages sit unused in `package.json`.
- **Phase 2 Plan:** Real Moyasar/Mada/Apple Pay + COD flow with server-created payment intents, HMAC-verified webhooks, replay protection, and server-verified amounts before `paid` status.

### Layer 9: File & Upload Security (`MISSING`)
- **Affected Files:** `src/components/admin/ProductForm.jsx:135-137`
- **Current Implementation:** Text `<Input>` URL only; `grep 'type="file"' src/` = 0 hits; `grep 'Upload*File' src/` = 0 hits.
- **Phase 2 Plan:** S3/R2 pre-signed or validated upload endpoint checking magic bytes, MIME allowlist, `<= 5 MB`, EXIF strip, and WebP re-encoding.

### Layer 10: API Security (`PARTIAL`)
- **Affected Files:** `src/lib/server-fns.js`, `src/routes/api/itime.js`
- **Current Implementation:** TanStack Start RPC endpoints; zero rate limiting on `placeOrder`, login, OTP, or coupon endpoints; `/api/itime` is an unauthenticated template endpoint.
- **Phase 2 Plan:** Redis-backed sliding-window rate limits per IP/user, CSRF double-submit/SameSite cookie protection, strict CORS allowlist.

### Layer 11: Database & Infrastructure Security (`MISSING`)
- **Current Implementation:** No PostgreSQL instance exists; `mockBase44.js` runs with `client.asServiceRole = client` in memory.
- **Phase 2 Plan:** Separate migration vs runtime least-privilege DB roles, TLS-enforced connections, parameterized Drizzle queries, `REVOKE UPDATE/DELETE` on immutable ledgers.

### Layer 12: Secrets & Supply-Chain Hygiene (`PARTIAL`)
- **Affected Files:** `.env.example`, `package.json`, `vite.config.js`
- **Tests / Results:** `grep` scan for private keys/Stripe keys/AWS keys in `src/` returned **0 hits**. `.env.example` contains variable names only.
- **Gaps:** `package.json` ships 14+ unused heavy dependencies prebundled by `vite.config.js`.

### Layer 13: Audit Logging & Non-Repudiation (`PARTIAL`)
- **Current Implementation:** `StockMovement` logs order stock changes (`actor: "system"` or admin user id on cancellation). No `AuditLog` exists for product price edits, deletions, category mutations, promotion edits, settings updates, or login/RBAC events.

### Layer 14: Observability, Backups & Incident Response (`MISSING`)
- **Current Implementation:** Basic `console.error` on `StockMovement` failure. No structured logs, request IDs, DB health checks, error tracking, or PostgreSQL backup/restore procedures.
