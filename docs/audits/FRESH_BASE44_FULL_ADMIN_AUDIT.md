# FRESH Base44 — Full Admin Operations, Business Completeness & Production Readiness Audit

**Project:** FRESH Web App (Base44 / TanStack Start + Cloudflare Workers)
**Published URL:** https://fresh-copy-49a90ea2.base44.app
**Audit type:** READ-ONLY (no code, entity, route, DB, theme, or checkout changes were made)
**Audit date:** 2026-11-20
**Auditor scope:** `src/routes/**`, `src/components/**`, `src/lib/**`, `base44/entities/**`, build/test/lint output
**Explicitly excluded:** the separate FRESH Android / Django project. Nothing in this report references it.

---

## 0. Methodology & evidence standard

| Step | Command / action | Result |
|---|---|---|
| File inventory | `find src/routes src/components src/lib`, `ls base44/entities` | 34 routes, 7 entities, 30 lib modules |
| Static review | Full read of all admin routes, checkout flow, contexts, `server-fns.js`, `inventory.js`, `auth-middleware.js`, `adminGate.jsx`, `ProductForm.jsx`, entity schemas | done |
| Unit tests | `npx vitest run` | **97/97 passed, 7 files** |
| Lint | `npx eslint . --quiet` | **1 error** (`cartContext.jsx:16 no-unreachable`) |
| Build | `npm run build` | **exit 0** |
| Bundle measurement | `find dist/client/assets -name "*.js"` | **964 KB total client JS**, largest chunk 389 KB |
| Grep probes | uploads, payments, coupons, `minOrderHalalas`, pagination, `dangerouslySetInnerHTML`, `base44/agents` | see §2 |
| Live click-through | **not performed** | this environment has no interactive browser session for the app |

**Definition of "VERIFIED" used in this audit:** the behaviour was confirmed by reading the governing source **and** by an executed check (unit test, build, lint, or grep proving presence/absence). It does **not** mean a human clicked through the flow. Everything requiring runtime interaction is listed in §11 as NOT VERIFIED.

---

## 1. Executive verdict

FRESH Base44 is a **well-architected catalogue + order-intake prototype with a genuinely secure admin write layer**. The admin authorization model is the strongest part of the codebase: 18 admin server functions each carry `requireAdmin`, and every entity's write RLS is `role: admin`. The inventory engine (conditional atomic decrement, compensation on partial failure, movement audit, cancellation restore) is carefully built and unit-tested.

It is **not a commercially operable store**, and **not ready for a public Beta that takes money**, because:

1. **The delivery fee is decided by the browser** (P0 trust-boundary violation), and the admin's configured fee is never used.
2. **The minimum order is never enforced** anywhere.
3. **`Order` allows anonymous create directly through the public SDK**, bypassing `placeOrder` entirely.
4. **No payment processing exists** — checkout is explicitly a demo.
5. **Customer accounts are a localStorage mock** — orders carry no verified identity.
6. **No legal/compliance pages exist** (Saudi e-commerce regulation + PDPL).
7. **Product image upload does not exist** — the chain breaks at the first step (no file picker at all).

**Answer to "Beta or not?"** — Not as a commercial store. A **closed, invite-only "storefront preview" Beta with no money and no real customer data** is defensible today. See §10 and the roadmap.

---

## 2. System map (what actually exists)

### 2.1 Entities (7)
`Product`, `Category`, `Order`, `Promotion`, `StockMovement`, `StoreSettings`, `User` (built-in).

**Absent:** Customer, Coupon, DeliveryZone, Courier, Employee/Staff, AuditLog, Invoice, LegalPage, Notification, AiTask.

### 2.2 Routes (34)
**Storefront (`_fresh`):** `/`, `/categories`, `/category/:id`, `/product/:id`, `/search`, `/favorites`, `/cart`, `/checkout`, `/checkout/review`, `/checkout/payment`, `/order/confirm`, `/orders`, `/orders/:id`, `/notifications`, `/profile`, `/settings`.

**Admin:** `/admin`, `/admin/products`, `/admin/products/new`, `/admin/products/:id`, `/admin/categories`, `/admin/orders`, `/admin/orders/:id`, `/admin/inventory`, `/admin/promotions`.

**Auth:** `/login`, `/register`, `/forgot-password`, `/reset-password`, `/welcome`.

### 2.3 Server functions (26 in `src/lib/server-fns.js`)
- **8 public:** `listStorefrontProducts`, `getProduct`, `listCategories`, `getActivePromotion`, `listActivePromotions`, `getStoreSettings`, `getServerInfo`, and **`placeOrder`** (the only public writer).
- **18 admin, all `middleware([requireAdmin])`:** dashboard stats, products CRUD ×4, categories CRUD ×4, orders read/update ×3, stock movements, promotions CRUD ×4, store settings write.

### 2.4 Two parallel identity systems (critical architectural fact)
| System | Used by | Reality |
|---|---|---|
| Base44 `AuthProvider` (`src/lib/AuthContext.jsx`) | `/admin`, settings, store settings | **Real**, token-based, server-enforced |
| `DemoAuthProvider` (`src/lib/demoAuthContext.jsx`) | `/login`, `/register`, `/profile`, storefront | **Mock** — any email/password is accepted, no verification, no server session |

Consequence: the customer side has **no authenticated identity**, so orders cannot be attributed, listed, or protected per-customer.

---

## 3. Page-by-page admin audit (checklist A–J)

Legend: ✅ present & working · ⚠️ partial · ❌ missing · 🔒 server-enforced

### A. Dashboard — `/admin` (`admin.index.jsx`, 129 lines) — ⚠️ PARTIAL

| Check | Result |
|---|---|
| Page exists / works | ✅ loader aggregates `adminDashboardStats()` + `adminListOrders()` |
| Real data | ✅ counts/sums from entities via `count`/`aggregate` |
| Auth | 🔒 `requireAdmin` on both server functions |
| Loading state | ❌ no `pendingComponent` |
| Empty state | ✅ per-panel empty copy |
| Error state | ⚠️ falls to global `DefaultCatchBoundary` |
| Responsive | ✅ `grid-cols-2 lg:grid-cols-4` |
| Tests | ❌ none for the aggregation shape |

**Present:** total products/active, out-of-stock, low-stock, total orders, new orders, awaiting prep, expiring soon, total sales, 5 recent orders.
**Missing (requested):** sales **today / week / month**, **average order value**, **net profit**, **best-selling products**, **sales-over-time chart**, **overdue orders**, **pending tasks**, any date-range control.

### B. Product Management — `/admin/products` (+ new, edit) — ⚠️ PARTIAL

| Check | Result |
|---|---|
| Exists / works | ✅ list, create, edit, delete, active toggle |
| Real data / CRUD | ✅ full CRUD against `Product` |
| Auth | 🔒 `adminCreate/Update/DeleteProduct` + admin-only RLS |
| Loading | ❌ no pending component |
| Empty | ✅ "لا توجد منتجات مطابقة" |
| Error | ⚠️ toast only, global boundary |
| Responsive | ✅ table collapses (`hidden sm:table-cell`) |
| Tests | ✅ `adminValidation.test.js` covers product validation |

**Present:** Arabic/English name, category, unit + unit label + step, price (halalas) with SAR preview, stock, expiry date, tags, description, active flag, search by name, filter by category/status, delete confirmation.
**Missing:** **image upload (see §4)**, multiple images, SKU, barcode, cost price, brand, country of origin, per-product discount, import/export, bulk edit/archive.

### C. Inventory — `/admin/inventory` — ⚠️ READ-ONLY

| Check | Result |
|---|---|
| Exists / works | ✅ stock table + movement feed |
| Real data | ✅ `Product` + `StockMovement` |
| Auth | 🔒 `adminListStockMovements` + admin-only RLS |
| Loading | ✅ the **only** route with `pendingComponent` |
| Empty | ✅ both sections |
| Error | ✅ dedicated `errorComponent` |
| Tests | ✅ `inventory.test.js` (15 tests) for pricing/movement/restore logic |

**Present:** current stock per product with tone (out/low/available), movement ledger (deduct / restore / adjust) with before→after, reason, order link, actor.
**Missing:** stock **adjustment UI** (the `admin_adjust` movement type exists in the entity but **no server function creates it**), stock counts/stocktake, wastage/damage, transfers between warehouses, warehouse model, inventory cost valuation, low-stock alerting (display only, no notification), pagination (loads 50 movements).

### D. Orders & Sales — `/admin/orders` (+ detail) — ✅ CORE WORKS

| Check | Result |
|---|---|
| Exists / works | ✅ list, search (code/customer), status filter, detail |
| Real data | ✅ `Order` entity |
| Status changes | ✅ guarded transitions (`isValidStatusTransition`), terminal states locked |
| Cancel | ✅ restores stock **at most once** (`stockDeducted` guard) |
| Auth | 🔒 `requireAdmin` + admin-only read/update/delete |
| Loading / Empty | ⚠️ empty ✅, loading ❌ |
| Tests | ✅ transition + restore rules covered in `adminValidation.test.js` / `inventory.test.js` |
| Responsive | ✅ cards on mobile |

**Present:** code, status badge, items, subtotal/delivery/total, address, phone, payment method label, timeline, cancel dialog.
**Missing:** **assignment to employee/courier**, **change history / audit log**, **overdue filter**, **invoice (view/print/PDF)**, **refund** (cancel only restores stock; no money movement, no refund record), **partial cancel**, **order notes to customer**, **pagination** (loads 500), **real payment status** (there is no payment).

### E. Customers — ❌ MISSING
No entity, no route, no server function. Orders store `customerName`/`customerPhone` as optional free text that the checkout **never sends** (`checkout.payment.jsx` posts only address + payment method). No customer list, order history per customer, lifetime value, repeat-customer view, complaints, or account management.

### F. Employees & Roles — ❌ MISSING
Only the built-in `admin` / `user` roles. No staff records, no granular per-module permissions, no activity log, no deactivation. (Security is not compromised — admin is all-or-nothing and correctly enforced — but the requested staffing model does not exist.)

### G. Delivery Management — ❌ MISSING (only a global fee field)
No delivery zones, no per-zone fee, no couriers, no assignment, no time slots, no delivery proof, no failed-delivery state. `StoreSettings.deliveryFeeHalalas` exists but is **not read by checkout** (§5.1). Cart uses the hardcoded `DELIVERY` constant from `demoData.js` (15.00 SAR, free over 100.00 SAR).

### H. Promotions — `/admin/promotions` — ⚠️ DISPLAY ONLY
Full CRUD ✅ (title, subtitle, badge, image URL, discount %, date range, active toggle) with admin auth and validation tests.
**But:** `discountPercent` is rendered as banner text only. **No price is ever discounted**, no coupon codes, no usage limits, no min-order rule, no stacking rules. The customer-facing carousel is marketing copy, not a pricing engine.

### I. Reports & Analytics — ❌ MISSING
No reports route. No sales/profit/inventory/returns/employee/delivery reports, no date ranges, no Excel/PDF export. Profit is **impossible** as modelled: `Product` has no cost field.

### J. Store Settings — `/settings` (admin section) — ✅ STORED, ⚠️ NOT ENFORCED
Store name, logo URL, phone, email, address, hours, open flag, min order, delivery fee — validated client **and** server, admin-only write + RLS ✅.
**But** the two commercial values (fee, minimum) are **never applied** at checkout (§5). Also the public `getStoreSettings` returns `updatedBy` (an admin user id) — minor information disclosure.

---

## 4. Product image upload audit — the chain breaks at step 1

| Stage | Status | Evidence |
|---|---|---|
| Device image picker | ❌ **ABSENT** | `grep -rn 'type="file"' src/` → **0 matches** |
| Preview | ❌ absent | no preview component in `ProductForm` |
| Validation (size/type) | ❌ absent | no upload code at all |
| Image processing (crop/resize) | ❌ absent | — |
| Base44 storage upload | ❌ **ABSENT** | `grep UploadPublicFile/UploadPrivateFile/UploadFile` → **0 matches** |
| Persistent URL | ❌ never produced | — |
| Saved to entity | ⚠️ **manual URL text field only** | `ProductForm.jsx:135-137` — `<Input value={form.image} …>` labelled "رابط الصورة" |
| Storefront display | ✅ works *if* a URL is pasted | `ProductImage` + branded emoji fallback |

**Exact break point:** there is no upload implementation anywhere in the project. An admin must already host an image elsewhere and paste a URL. Consequently: no multiple images (entity has a single `image` string), no replace/delete, no size/type limits, no unsafe-file protection — because no file ever reaches the server.

**No cosmetic button should be added.** The fix is a real pipeline: picker → client-side type/size validation → `UploadPublicFile` → store returned `file_url` on the product (and a future `images[]` array) → render → allow replace/delete.

---

## 5. Checkout & business rules audit

### 5.1 🔴 P0 — Delivery fee is client-controlled
`src/lib/server-fns.js:185`
```js
const { subtotalHalalas, deliveryFeeHalalas, totalHalalas } =
  computeTotals(pricedItems, data.deliveryFeeHalalas);   // ← browser-supplied
```
`data.deliveryFeeHalalas` originates from `useCart().deliveryFeeHalalas` (`checkout.payment.jsx:47`), which comes from `computeDeliveryFee(...)` using the hardcoded `DELIVERY` constant (`cartUtils.js:3,10`). `computeTotals` only clamps it to a non-negative integer (`inventory.js:70-74`).

**Impact:** any caller can post `deliveryFeeHalalas: 0` (or any number) and the order is created and priced accordingly. The admin's `StoreSettings.deliveryFeeHalalas` has **zero** effect on any order.
**Correct fix:** ignore the client fee entirely; read `StoreSettings` inside `placeOrder` and compute the fee server-side (with the free-over threshold also server-side).

### 5.2 🔴 P0 — Minimum order is never enforced
`grep -rn minOrderHalalas src/` shows it only in the settings form, its validator, and its tests. No check in `placeOrder`, no check in cart/checkout. A customer can order 1.00 SAR.

### 5.3 🔴 P0 — `Order` RLS allows anonymous create
`base44/entities/Order.jsonc:118` → `"create": {}` (open). Any visitor can call the public SDK directly:
```js
base44.entities.Order.create({ status: "delivered", totalHalalas: 999999, items: [] })
```
This bypasses `placeOrder` — no repricing, no stock deduction, no idempotency, arbitrary status.
**Safe fix:** set `create` to admin-only. `placeOrder` already writes with `asServiceRole` (`server-fns.js:159, 246`), so this change breaks nothing.

### 5.4 🟡 P1 — Idempotency has a race window
`placeOrder` checks `Order.filter({idempotencyKey})` then creates (`:163-171`, `:246`). Two concurrent identical submissions can both pass the check → duplicate order + double stock deduction. No unique index exists. Mitigation: post-create duplicate sweep (cancel+restore the loser) or a platform unique constraint.

### 5.5 ✅ What is correct
- Line prices are **recomputed server-side** from persisted `priceHalalas` (`validateAndPriceItems`, `inventory.js:20-66`); client line totals are ignored. ✅
- Inactive/missing products and invalid step multiples are rejected. ✅
- **Atomic conditional decrement** `updateMany({id, stock:{$gte:qty}}, {$inc:{stock:-qty}})` with `updated !== 1` → compensation of already-decremented lines. ✅
- Order-create failure compensates all decrements. ✅
- Cancellation restores stock at most once (`canRestoreStock` / `stockDeducted`). ✅
- Movement audit rows written best-effort. ✅
- Subtotal/total are integer halalas throughout. ✅

### 5.6 ❌ Missing from checkout
No payment capture, no tax/VAT line, no invoice, no discount/coupon application, no customer name/phone capture, no delivery slot, no address creation (the "add address" button is a toast stub), no real address book (hardcoded `DEMO_ADDRESSES`), no order confirmation from the server (confirmation page reads localStorage).

---

## 6. Security audit

| Area | Status | Evidence / note |
|---|---|---|
| Admin authentication | ✅ | Base44 token; `requireAdminAccess` in `beforeLoad` (`admin.jsx`) |
| Admin authorization (server) | ✅ | 18/18 admin fns carry `middleware([requireAdmin])`; 401 anonymous / 403 non-admin (`auth-middleware.js:64-75`) |
| RLS on entities | ⚠️ | Writes admin-only on all 6 custom entities ✅; **`Order.create` open** 🔴 (§5.3); `Product/Category/Promotion/StoreSettings` read open (intended for a public storefront) |
| UI-only protection | ✅ correctly **not** relied on | admin UI gate is explicitly documented as UX; server + RLS are the boundary |
| Server-side validation | ⚠️ | zod on every mutation ✅; **fee/min-order trust** 🔴 |
| Input validation | ✅ | lengths/enums/ranges on all admin inputs; product/promotion/settings validators unit-tested |
| Session management | ✅ | Platform-owned (Base44) for admin; customer side has **no** session (mock) |
| File upload security | N/A | no upload exists |
| XSS | ✅ | no user-controlled `dangerouslySetInnerHTML` (only `chart.jsx` internal); React escaping everywhere |
| CSRF | ✅ by architecture | token-based SDK calls, no cookie-auth form posts |
| Rate limiting | ❌ | `placeOrder` is public and writes; no throttling |
| Secrets management | ✅ | no keys in frontend; `ai.server.js` uses the platform gateway (and is unused) |
| Audit logs | ⚠️ | inventory movements only; **no admin action log** (price changes, deletions, settings changes are unattributed) |
| Data isolation | ❌ | orders are anonymous; a customer cannot read their own orders (RLS read = admin), and there is no ownership field |
| Error disclosure | ⚠️ | server returns Arabic messages + zod `details`; no stack traces — acceptable |
| Dead foreign scaffolding | ⚠️ | `src/lib/api/{config,httpClient,tokenStore,repositories}.js` describe a "future Django REST backend"; unused by app code (only `api.test.js` imports `httpClient`). Contradicts the "no Django mixing" constraint → remove or repurpose. |

---

## 7. Performance audit

| Item | Finding |
|---|---|
| Route splitting | ❌ none — no `lazy()`/`createLazyRoute`; every route is eagerly bundled |
| Client JS | **964 KB total** (raw), largest chunk **389 KB**; no gzip figure measured here |
| Prefetching | ✅ `defaultPreload: "intent"` (`router.jsx`) |
| Data caching | ✅ TanStack Query client with SSR integration |
| Query invalidation | ✅ `router.invalidate()` after each admin mutation |
| Duplicate API calls | ⚠️ admin routes call `adminListProducts` + `adminListCategories` separately on 3 screens; dashboard makes 8 aggregate calls |
| Pagination | ❌ **none anywhere** — admin lists request `limit: 500`, storefront `limit: 500`, movements `limit: 50` |
| Skeletons | ❌ 1 of 30 routes has `pendingComponent` (`admin.inventory`) |
| Images | ⚠️ `?w=600` Unsplash param; no `srcset`/`sizes`, no lazy attribute on grids |
| Large tables | ⚠️ render all filtered rows in DOM |
| Shared cache across roles | ✅ not present — data fetched per request via server functions; no role-blind cache |
| Stale data in sensitive ops | ✅ admin mutations invalidate; no optimistic status changes |

**Proposed measurable budget (to adopt, not yet met):** LCP ≤ 2.5 s (mobile 4G), INP ≤ 200 ms, CLS ≤ 0.1, TTFB ≤ 800 ms (edge), initial admin route JS ≤ 250 KB gzip. Current build cannot be validated against these without a real-device run.

---

## 8. Business & legal completeness (Saudi market)

**No legal or policy page exists** (no `/about`, `/terms`, `/privacy`, `/returns`, `/shipping`, `/contact`, `/faq`, no CR/VAT block). For Saudi e-commerce (نظام التجارة الإلكترونية) and PDPL this is a **launch blocker**, not a nicety.

Required pages and the data each needs (content to be drafted by the business, reviewed by a lawyer — not generated here):
About · Terms & Conditions · Privacy Policy (PDPL: lawful basis, retention, data subject rights, processor disclosure) · Cookie Policy (only if cookies are actually used) · Shipping & Delivery · Returns & Refunds · Order Cancellation · Complaints & Suggestions · Contact · FAQ · Merchant information (legal name, CR number, VAT number, registered address) · Tax information.
All must be editable from admin (a `LegalPage` entity or `StoreSettings` sub-document), versioned, and linked from the footer + checkout.

---

## 9. Test execution results (actual, this audit)

| Suite | Type | Result |
|---|---|---|
| `money.test.js` | Unit | ✅ 18 passed |
| `cartUtils.test.js` | Unit | ✅ 17 passed |
| `inventory.test.js` | Unit | ✅ 15 passed |
| `adminValidation.test.js` | Unit | ✅ 24 passed |
| `storeSettings.test.js` | Unit | ✅ 8 passed |
| `preferences.test.js` | Unit | ✅ 12 passed |
| `api.test.js` | Unit (dead module) | ✅ 3 passed |
| **Total** | | **✅ 97/97 in 7 files** |
| Build | `npm run build` | ✅ exit 0 |
| Lint | `eslint --quiet` | ❌ 1 error: `cartContext.jsx:16 no-unreachable` |
| Integration tests | — | ❌ none (no DB-backed tests) |
| Entity / RLS tests | — | ❌ none |
| Server-function tests | — | ❌ none (no HTTP-level tests of the 26 functions) |
| UI tests | — | ❌ none (no component/e2e harness) |
| Manual click-through | — | ❌ not performed |

**Not verifiable in this environment:** RLS behaviour under a real non-admin token; `updateMany` conditional-update atomicity under true concurrency; Google/SSO/MFA flows; email delivery; real image upload; payment capture; mobile layout on physical devices; LCP/INP/CLS.

---

## 10. Risk register

### P0 — blocks operation / financial or security integrity
1. Delivery fee accepted from the browser (§5.1).
2. Minimum order not enforced (§5.2).
3. `Order.create` open to anonymous callers (§5.3).
4. No payment processing — cannot collect money (§5.6).
5. Customer identity is a mock; orders are unattributed and unreadable by the buyer (§2.4, §6).
6. No legal/PDPL pages (§8).

### P1 — core selling & admin completeness
7. Product image upload absent (§4).
8. Category creation broken — `slug` is stripped by `CategoryInput` (§12.1).
9. No customers module (§3E).
10. No coupons / no discount applied (§3H).
11. No delivery zones / couriers (§3G).
12. No invoice or tax breakdown.
13. No refund record.
14. No admin audit log.
15. Idempotency race (§5.4).
16. Category delete has no server-side "has products" guard (UI-only check) — orphaned products possible.
17. No pagination / skeletons (§7).

### P2 — operations, analytics, staffing
18. Dashboard lacks time-series, AOV, top products, profit (§3A).
19. No reports/exports (§3I).
20. No employees/roles module (§3F).
21. Inventory adjustments/stocktake/transfers absent (§3C).
22. Notifications are preferences only; notifications page is static demo data.
23. Order assignment, overdue filter, notes.
24. Product master data gaps (SKU, barcode, cost, brand, origin, multi-image).
25. Import/export, bulk edit.

### P3 — advanced
26. AI Staff (entirely absent — §12).
27. Route splitting, image optimisation, prefetch tuning.
28. Remove dead Django-era scaffolding.

---

## 11. Answers to the ten final questions

1. **What actually works?** Admin auth + RLS; product/category/promotion/order/inventory/store-settings admin screens against the real DB; server-side re-pricing and stock deduction on order placement; cancellation restore; theme + settings centre; 97 unit tests; clean build.
2. **What works partially?** Dashboard (no time-series/profit/AOV), inventory (read-only), promotions (display only), idempotency (no unique constraint), forgot/reset password (English, and customers have no real accounts).
3. **What is UI only?** Customer login/register, "my orders" (localStorage + seeded demo orders), favourites (device-local), notifications page (static array), checkout addresses (hardcoded), payment selection (no capture), promotion discount (banner text), store open flag (display only).
4. **What is missing from the admin?** Customers, employees/roles, delivery, coupons, reports/exports, invoices, refunds, audit log, inventory adjustments, legal-page management, notifications sending.
5. **What blocks running the store?** The six P0 items above — money cannot be taken, fees/minimums are unenforceable, orders are forgeable, customers are anonymous, and the store has no legal pages.
6. **How to build AI Staff safely?** Only as propose-then-approve, tool-scoped, audited tasks: separate AI profiles from the admin role, allowlist a small tool set per task, never grant delete/price/refund tools directly, route every write through the existing `requireAdmin`-equivalent service boundary with a human approval step, log every run, and keep the model key server-side only. Full architecture in the roadmap (§AI Staff).
7. **What to fix first?** The P0 list, in this order: server-side fee + minimum → lock `Order.create` → real customer identity → payments → legal pages.
8. **What are the phases to commercial completion?** See the roadmap: Phase 0 critical fixes → 1 checkout/store rules → 2 product & images → 3 admin operations → 4 inventory & delivery → 5 employees & permissions → 6 reports → 7 legal → 8 AI Staff → 9 performance & security → 10 production readiness.
9. **What should be deferred?** AI Staff, route splitting, image optimisation, multi-warehouse, import/export — all P3/P2 after the money path is safe.
10. **Beta?** **No public commercial Beta today.** A closed storefront preview with no payments and no real customer data is acceptable. Commercial Beta is gated on Phase 0 + Phase 1 + Phase 7 (legal).

---

## 12. Defect detail (reproducible from source)

### 12.1 Category creation drops `slug`
`src/lib/server-fns.js:400-405` — `CategoryInput` = `{ name, emoji, active, sortOrder }`. The admin form (`admin.categories.jsx:110-119`) sends `slug`, but zod's object mode strips unknown keys, so `adminCreateCategory` creates a category **without `slug`** — while `Category.jsonc` requires `slug` and `Product.categoryId` references that slug. Result: category creation is broken or produces an unreferenceable category. `adminUpdateCategory` also cannot change `slug`.
**Fix:** add `slug: z.string().min(1).max(40).regex(/^[a-z0-9-]+$/)` to `CategoryInput`.

### 12.2 Lint error
`src/lib/cartContext.jsx:16` — unreachable `return []` after the `try/catch` that already returns in both branches. Pre-existing; harmless at runtime; fails `npm run lint`.

### 12.3 Category delete guard is client-side only
`admin.categories.jsx:87-91` blocks deletion when products exist, but `adminDeleteCategory` (`server-fns.js:429`) deletes unconditionally. An admin (or a script with admin token) can orphan products.

### 12.4 Dead modules referencing another project
`src/lib/api/repositories.js` header: *"Repository interfaces for the future Django REST Framework backend."* Unused by the app; only its sibling `httpClient` is imported by a test. Also `src/lib/ai.server.js` is unused.

### 12.5 `getStoreSettings` returns `updatedBy`
Public read spreads the full record (`server-fns.js:607-615`), exposing an admin user id to anonymous visitors. Strip it before returning.

---

*End of audit. No application code, entity, route, theme, checkout, or database change was made during this audit.*
