# FRESH Base44 — Implementation Roadmap

**Baseline:** Micro Task 7B complete (theme system, Settings Center, store settings, 97/97 tests, build 0, 1 lint error).
**Starting point for this plan:** the READ-ONLY audit findings in `FRESH_BASE44_FULL_ADMIN_AUDIT.md`.
**Rule:** no phase starts until the previous phase's acceptance criteria are met and its tests are green.

**Priority key:** P0 = security / money / data that blocks operation · P1 = core selling & admin · P2 = operations, analytics, staffing · P3 = advanced.

**Phase order rationale:** money and identity first (you cannot safely sell without them), then the catalogue and admin depth, then operations, then AI. Slack notifications stay **out** of every phase until Phase 6 — they are not a store function.

---

## Phase 0 — Critical Fixes (P0) — "make it safe to take an order"

**Goal:** no client-controlled money, no forgeable orders, no fake identity, no missing legal surface.
**Est. size:** 4 microtasks · **Blocks:** every later phase.

### MT-0.1 — Server-authoritative delivery fee & minimum order
- **Files:** `src/lib/server-fns.js` (placeOrder), `src/lib/inventory.js` (pure rule), `src/lib/cartUtils.js`, `src/lib/cartContext.jsx`, `src/lib/__tests__/inventory.test.js`
- **Work:** read `StoreSettings` inside `placeOrder`; compute `deliveryFeeHalalas` server-side (flat fee + free-over threshold moved from `demoData.DELIVERY` into settings); reject orders below `minOrderHalalas` with 400; **ignore** `data.deliveryFeeHalalas` entirely (keep it in the zod schema only to accept and discard, or remove it).
- **Depends on:** —
- **Tests:** unit — fee resolution, free-over boundary, min-order boundary (equal / one halala below); integration — POST with `deliveryFeeHalalas: 0` still produces the configured fee.
- **Acceptance:** tampering with the fee changes nothing; sub-minimum order returns 400 with an Arabic message; admin-edited fee is reflected on the next order.

### MT-0.2 — Lock `Order.create` RLS
- **Files:** `base44/entities/Order.jsonc`
- **Work:** `create` → `{ "user_condition": { "role": "admin" } }`. Verify `placeOrder` still writes via `asServiceRole` (it does, `server-fns.js:159/246`).
- **Depends on:** —
- **Tests:** RLS test — anonymous `entities.Order.create` denied; `placeOrder` succeeds.
- **Acceptance:** anonymous direct SDK create returns 403/denied; order placement unaffected.

### MT-0.3 — Real customer identity
- **Files:** new `base44/entities/Customer.jsonc` (or reuse built-in `User` + profile), `src/routes/login.jsx`, `src/routes/register.jsx`, `src/routes/_fresh/profile.jsx`, `src/lib/AuthContext.jsx`, `src/lib/demoAuthContext.jsx` (retire), `src/lib/server-fns.js` (placeOrder)
- **Work:** replace the mock `DemoAuthProvider` with platform auth for customers; on order placement attach `customerId`, `customerName`, `customerPhone` from the verified session; make checkout require sign-in or capture a verified phone for guest checkout.
- **Depends on:** MT-0.2
- **Tests:** register → verify → order carries `customerId`; signed-out checkout is blocked or verified.
- **Acceptance:** no order exists without a resolvable customer; mock login removed from production paths.
- **Note:** this is the single largest P0 change; it touches the storefront identity used by profile/favourites/orders.

### MT-0.4 — Legal & compliance surface
- **Files:** new `base44/entities/LegalPage.jsonc`, new routes `src/routes/_fresh/about.jsx`, `terms.jsx`, `privacy.jsx`, `shipping.jsx`, `returns.jsx`, `contact.jsx`, `faq.jsx`, admin editor `src/routes/admin.legal.jsx`, footer component, `src/routes/_fresh/checkout.review.jsx` (link terms)
- **Work:** entity with `slug/title/body/version/updatedAt`; admin-only writes; public read; footer links; terms accepted + version stored on the order. Merchant info (legal name, CR, VAT) added to `StoreSettings` and shown in the footer + invoice.
- **Depends on:** — (content drafted by the business, reviewed by a lawyer; do not auto-generate final legal text)
- **Tests:** admin can publish a page; anonymous can read; checkout blocks without accepting the current terms version.
- **Acceptance:** all required pages exist, are admin-editable, versioned, and reachable from the footer and checkout.

**Phase 0 exit:** fee and minimum enforced server-side, order create locked, identity real, legal pages live. **Then** a closed preview Beta becomes defensible.

---

## Phase 1 — Checkout & Store Rules (P0/P1)

### MT-1.1 — Payment integration
- **Files:** payments integration setup, `src/routes/_fresh/checkout.payment.jsx`, `src/lib/server-fns.js`, `Order` entity (`paymentStatus`, `paymentIntentId`, `paidAt`)
- **Work:** connect the platform payment provider; create the payment intent server-side from server-computed totals; mark the order `placed` only after verified payment; webhook/return handler reconciles status.
- **Depends on:** Phase 0.1
- **Tests:** total mismatch rejected; unpaid order never marked paid; success/failure/cancel paths.
- **Acceptance:** a real card payment creates a paid order; a forged success redirect does not.

### MT-1.2 — Tax / VAT
- **Files:** `StoreSettings` (`taxRatePercent`, `pricesIncludeTax`), `src/lib/inventory.js` (`computeTotals`), `Order` (`taxHalalas`, `taxRateSnapshot`), invoice.
- **Acceptance:** VAT shown, stored per order as a snapshot, and reconciled in the invoice.

### MT-1.3 — Invoice
- **Files:** new `src/routes/_fresh/orders.$orderId.invoice.jsx` or server-rendered PDF, `Order` snapshot fields.
- **Acceptance:** invoice totals equal order totals; buyer and admin can both open it; VAT breakdown present.

### MT-1.4 — Refunds
- **Files:** `Order` (`refundedHalalas`, `refundStatus`), `src/lib/server-fns.js` (`adminRefundOrder`), admin order detail UI.
- **Acceptance:** refund ≤ paid amount; recorded with actor + reason; stock policy explicit (restock or not).

### MT-1.5 — Idempotency hardening
- **Files:** `placeOrder`, `Order.idempotencyKey`.
- **Work:** platform unique constraint if available; otherwise post-create duplicate sweep that cancels + restores the loser.
- **Acceptance:** 10 concurrent identical submits → exactly 1 order, 1 stock deduction.

### MT-1.6 — Customer order history & confirmation from the server
- **Files:** `src/routes/_fresh/orders.index.jsx`, `orders.$orderId.jsx`, `order.confirm.jsx`, `src/lib/ordersContext.jsx` (remove seeded demo orders), new `listMyOrders`/`getMyOrder` server fns filtered by `customerId`.
- **Acceptance:** history survives device change; a buyer cannot read another buyer's order.

### MT-1.7 — Address book
- **Files:** new `base44/entities/Address.jsonc` (owner-scoped RLS), checkout address screen, profile.
- **Acceptance:** customer adds/edits/deletes own addresses; checkout uses them.

**Phase 1 exit:** money path complete and safe; Beta can accept real orders.

---

## Phase 2 — Product & Image Management (P1)

### MT-2.1 — Image upload pipeline (the broken chain)
- **Files:** new `src/components/admin/ImageUploader.jsx`, `src/components/admin/ProductForm.jsx`, `Product` (`image` kept + `images[]`), `src/lib/imageValidation.js`
- **Work:** `<input type="file" accept="image/*">` → preview → type/size check (≤5 MB, jpg/png/webp) → `UploadPublicFile` → persist returned `file_url`. Replace + delete. Branded fallback already exists in `ProductImage`.
- **Depends on:** —
- **Tests:** unit — validation rejects wrong type/oversize; manual — upload survives reload.
- **Acceptance:** an admin can add a product photo from their phone with no URL typing; the image persists and renders on the storefront.
- **Note:** decide storage visibility first — product photos are public by nature → `UploadPublicFile` (stored publicly).

### MT-2.2 — Multiple images + gallery
- **Acceptance:** ≥3 images, reorderable, first = cover.

### MT-2.3 — Product master data
- **Files:** `Product.jsonc` + `ProductForm` + validators/tests.
- **Fields:** SKU (unique), barcode, cost price, brand, country of origin.
- **Acceptance:** duplicate SKU rejected; cost enables profit reporting.

### MT-2.4 — Fix category `slug`
- **Files:** `src/lib/server-fns.js` (`CategoryInput`), tests.
- **Acceptance:** create/edit category works and the slug is selectable in the product form.

### MT-2.5 — Import / export & bulk edit
- **Acceptance:** CSV/XLSX round-trip of 100 products; bulk activate/archive.

**Phase 2 exit:** catalogue can be operated by a non-technical admin without external image hosting.

---

## Phase 3 — Complete Admin Operations (P1/P2)

### MT-3.1 — Customers module
- **Files:** `Customer` entity (or derived from users+orders), `src/routes/admin.customers.index.jsx`, `admin.customers.$customerId.jsx`, server fns.
- **Acceptance:** list, search, order history, LTV, repeat flag, complaints link.

### MT-3.2 — Admin audit log
- **Files:** new `base44/entities/AuditLog.jsonc` (admin-only RLS), `src/lib/audit.js`, wrap admin mutations.
- **Acceptance:** every create/update/delete records actor, entity, before/after (or changed keys), timestamp; admin can filter.

### MT-3.3 — Order operations depth
- **Acceptance:** assign to staff/courier, overdue filter, notes, change history from the audit log.

### MT-3.4 — Promotions → real discount engine
- **Files:** `src/lib/pricing.js`, `Promotion`/`Coupon` entities, `placeOrder`.
- **Acceptance:** discount applied server-side; stacking rules enforced.

### MT-3.5 — Coupons
- **Files:** new `base44/entities/Coupon.jsonc` (`code`, `type`, `value`, `minOrder`, `maxUses`, `perCustomer`, `startsAt`, `endsAt`, `active`), redemption counter, admin CRUD, checkout field.
- **Acceptance:** usage limits enforced server-side; invalid/expired code rejected with a clear message.

### MT-3.6 — Dashboard depth
- **Acceptance:** today/week/month, AOV, top products, sales-over-time, overdue count — all reconciling with entity aggregates.

**Phase 3 exit:** an admin can run the day-to-day without touching the database.

---

## Phase 4 — Inventory & Delivery (P2)

### MT-4.1 — Manual stock adjustments + stocktake
- **Files:** `adminAdjustStock` server fn, inventory UI form, movement type `admin_adjust` (already in the entity).
- **Acceptance:** adjustment writes a movement with actor + reason; stocktake variance report.

### MT-4.2 — Wastage & expiry actions
- **Acceptance:** wastage reduces stock and is reportable; expired products are blocked from sale.

### MT-4.3 — Delivery zones, couriers, slots, proof
- **Files:** `DeliveryZone`, `Courier` (or staff role), order assignment, delivery proof upload, failure status.
- **Acceptance:** fee resolves by zone server-side; order assignable; failed delivery recorded.

### MT-4.4 — Inventory pagination + movement search
- **Acceptance:** older movements and large catalogues page through.

**Phase 4 exit:** operations staff can work inventory and delivery from the UI.

---

## Phase 5 — Employees & Permissions (P2)

### MT-5.1 — Staff records + invites
- **Files:** `User` extension or `Staff` entity, invite flow, admin UI.
- **Acceptance:** invite/deactivate; deactivated staff get 403 immediately.

### MT-5.2 — Granular permissions
- **Files:** `src/lib/permissions.js` (module × action matrix), replace binary `requireAdmin` with `requirePermission(module, action)` while keeping `requireAdmin` for admin-only paths; RLS stays admin-scoped, permission checks gate server functions.
- **Acceptance:** a "catalog editor" cannot read orders or issue refunds (403 at the server).

### MT-5.3 — Activity log per employee
- **Acceptance:** every privileged write attributed in the audit log UI.

**Phase 5 exit:** least-privilege staffing works without sharing the admin account.

---

## Phase 6 — Reports & Analytics (P2)

### MT-6.1 — Sales & profit reports (needs cost from MT-2.3)
### MT-6.2 — Inventory valuation & movement report
### MT-6.3 — Returns/cancellations & delivery performance
### MT-6.4 — Export Excel/PDF
### MT-6.5 — Notifications delivery (email/SMS) + store alerts — **only now**
- **Acceptance:** reports reconcile with orders; exports match on-screen; alerts honour preferences.

---

## Phase 7 — Legal & Policies (P0/P1 — pulled earlier if Beta is public)

Covered by MT-0.4. This phase only adds: complaints inbox (MT-7.1), cookie policy + consent if cookies are introduced (MT-7.2), and annual review/versioning of policies (MT-7.3).

---

## Phase 8 — AI Staff Architecture (P3 — design only, do not build yet)

**Non-negotiable rules (from the brief):** no full admin rights · no delete / price change / refund without authorized approval · task-scoped tools only · every action logged · suggestion separated from execution · sensitive tasks require human approval · no API keys in the frontend.

### 8.1 Data model (proposed entities)
| Entity | Purpose | Key fields |
|---|---|---|
| `AiEmployee` | profile | `name`, `role`, `instructions`, `model`, `enabled`, `pausedUntil`, `monthlyBudgetCredits`, `allowedTools[]` |
| `AiTask` | definition + queue item | `employeeId`, `type`, `inputRef` (order/product id), `status` (`queued/running/awaiting_approval/done/failed/cancelled`), `attempts`, `scheduledAt`, `costCredits` |
| `AiSuggestion` | propose vs execute | `taskId`, `kind`, `payload`, `status` (`proposed/approved/rejected/applied`), `reviewedBy`, `reviewedAt` |
| `AiRunLog` | audit | `taskId`, `employeeId`, `tool`, `inputSummary`, `outputSummary`, `tokens`, `costCredits`, `error`, `startedAt`, `finishedAt` |

### 8.2 Execution model
`AiTask` is created (manual or scheduled) → a server function picks one queued task → the employee runs **read-only tools first** → produces an `AiSuggestion` → stops. **Nothing mutates.** An authorized human approves → a *separate* server function applies the suggestion through the **existing validated admin server functions** (never raw entity writes). Rejections are recorded with a reason.

### 8.3 Tool allowlist per employee (examples)
| Employee | Allowed tools | Forbidden |
|---|---|---|
| Product Assistant | read products, propose description/category/tags | any write, delete, price |
| Inventory Assistant | read stock/movements, propose alerts | adjust stock |
| Order Assistant | read orders, summarize overdue | change status |
| Support Assistant | read orders + FAQ, draft reply text | send email, refund |
| Reports Assistant | read aggregates, draft report | any write |
| Operations Assistant | read everything, compose daily digest | any write |

Sensitive writes (price, refund, delete, status change) are **never** AI tools — they exist only as human-approved suggestions applied by an admin action.

### 8.4 Guardrails
- Budget cap per employee (`monthlyBudgetCredits`) + per-task cap; auto-pause on breach.
- Retry policy: max 3 attempts, exponential backoff, then `failed` + alert.
- Kill switch: `enabled=false` or `pausedUntil` stops dequeue immediately.
- All model calls server-side via the AI gateway (`src/lib/ai.server.js` already provides the adapter) — the key never reaches the browser.
- Every run writes `AiRunLog`; every applied suggestion writes the normal `AuditLog` with `actor: "ai:<employeeId>"` + `approvedBy`.
- PII: AI input is minimised (ids + aggregates, not full customer records) for PDPL safety.

### 8.5 Suggested build order (each a microtask, all P3)
MT-8.1 entities + admin read-only list → MT-8.2 task queue + manual enqueue → MT-8.3 one employee (Product Assistant) producing suggestions → MT-8.4 approval UI → MT-8.5 apply-through-existing-admin-fns → MT-8.6 run log + budget + pause → MT-8.7 remaining employees → MT-8.8 scheduling.

**Acceptance for the whole phase:** no AI path can mutate data without an `approvedBy`; every run is logged; disabling an employee stops all activity within one queue cycle; no secret is present in any client bundle.

---

## Phase 9 — Performance & Security Hardening (P2)

### MT-9.1 — Route splitting
Split admin routes and heavy deps (`recharts`, `jspdf`, `html2canvas`) behind `lazy()`. **Acceptance:** initial admin route ≤ 250 KB gzip (baseline today: 964 KB total raw client JS, largest chunk 389 KB).
### MT-9.2 — Pagination everywhere + server-side search/filter
**Acceptance:** no list requests `limit: 500`; "load more" via cursor.
### MT-9.3 — Skeletons + scoped error states on all 30 routes.
### MT-9.4 — Rate limiting on public writes (`placeOrder`, coupon attempts).
### MT-9.5 — Image optimisation (`srcset`, lazy loading, correct dimensions).
### MT-9.6 — Remove dead scaffolding: `src/lib/api/*` (Django-era), unused `ai.server.js` until Phase 8, fix `cartContext.jsx:16` lint error.
### MT-9.7 — Security regression suite: RLS tests per entity, server-fn auth tests (401/403), order-flow integration tests.
**Budget to hold:** LCP ≤ 2.5 s (mobile 4G) · INP ≤ 200 ms · CLS ≤ 0.1 · TTFB ≤ 800 ms.

---

## Phase 10 — Production Readiness (P0 gate)

- Manual click-through of every critical flow, documented: browse → cart → checkout → pay → confirm → admin status → deliver → invoice → refund → cancel.
- Mobile device pass (iOS Safari + Android Chrome).
- Load test `placeOrder` concurrency (the atomic-decrement assumption is currently **unproven live**).
- Backup/restore drill for entities; data-retention policy per PDPL.
- Error monitoring + alerting; secrets rotation check.
- Final legal review sign-off (terms, privacy, returns, merchant info).
- Support runbook (who answers complaints, SLA).

**Exit:** every P0 and P1 item in the matrix is closed; a commercial Beta can open.

---

## Defer list (explicitly not now)
AI Staff (Phase 8) · multi-warehouse · advanced image processing · import/export · favourites sync · employee performance reporting · cookie consent (until cookies exist) · route-level prefetch tuning beyond `intent`.

**Slack notifications are not on this roadmap** until Phase 6.5, after the store can actually sell.

---

## Dependency graph (summary)

```
Phase 0 (fee, min order, Order.create, identity, legal)
   └─> Phase 1 (payments, tax, invoice, refunds, idempotency, order history, addresses)
          ├─> Phase 2 (image upload, product data, category slug, import/export)
          │      └─> Phase 6 (reports need cost data)
          ├─> Phase 3 (customers, audit log, coupons, dashboard depth)
          │      └─> Phase 5 (employees, permissions)
          ├─> Phase 4 (inventory ops, delivery)
          └─> Phase 7 (complaints, cookie policy)
                 └─> Phase 8 (AI staff — last)
                        └─> Phase 9 (performance & security)
                               └─> Phase 10 (production gate)
```
