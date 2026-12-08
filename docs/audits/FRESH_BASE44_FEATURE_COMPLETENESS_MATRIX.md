# FRESH Base44 — Feature Completeness Matrix

**Status vocabulary (as required):**
`IMPLEMENTED & VERIFIED` · `IMPLEMENTED BUT PARTIAL` · `UI ONLY` · `BACKEND ONLY` · `BROKEN` · `MISSING` · `NOT VERIFIED`

> **"VERIFIED" = confirmed by reading the governing source *and* an executed check** (unit test / build / lint / grep). It does **not** mean a human clicked the flow. Runtime-interaction-only items are marked `NOT VERIFIED`.

---

## 1. Admin — Dashboard

| Feature | Current Status | Evidence | Missing Work | Priority | Dependencies | Acceptance Criteria |
|---|---|---|---|---|---|---|
| Dashboard page + aggregates | IMPLEMENTED BUT PARTIAL | `admin.index.jsx`; `adminDashboardStats` (counts, sums, low/out stock, expiring, 5 recent orders) | time-series, AOV, top products, profit, overdue, pending tasks | P2 | Product cost field (profit) | Loads < 1.5 s; numbers match entity `count`/`aggregate` for the same filter |
| Sales today / week / month | MISSING | only lifetime `totalSales` | date-bucketed aggregate (`dateBucket`) | P2 | — | Each figure reconciles with orders in that window |
| Average order value | MISSING | — | derived metric | P2 | — | AOV = totalSales / deliveredOrders, shown with definition |
| Net profit | MISSING | `Product` has no cost field | cost price + margin model | P2 | P1 product cost | Profit = revenue − COGS − delivery cost; documented formula |
| Best-selling products | MISSING | — | aggregate order items | P2 | — | Top-N by units and by revenue for a chosen range |
| Low-stock / expiring alerts (display) | IMPLEMENTED & VERIFIED | `adminDashboardStats` filters `stock <= 10`, `expiryDate` ≤ 3 days | push/email alerting | P2 | Notifications delivery | Alert list matches inventory state |
| Dashboard loading / error states | MISSING | no `pendingComponent` | skeleton + scoped error | P2 | — | No layout shift; error does not blank the shell |

## 2. Admin — Products

| Feature | Current Status | Evidence | Missing Work | Priority | Dependencies | Acceptance Criteria |
|---|---|---|---|---|---|---|
| Product list + search + filters | IMPLEMENTED & VERIFIED | `admin.products.index.jsx` (name search, category/status filters) | server-side search + pagination | P2 | — | 500+ products paginate; filter round-trips to server |
| Create / edit / delete / activate | IMPLEMENTED & VERIFIED | `adminCreate/Update/DeleteProduct`, `ProductForm.jsx`; RLS admin | — | — | Admin-only 403 for non-admin (already) |
| Product validation (shared) | IMPLEMENTED & VERIFIED | `adminValidation.js` + 24 tests | — | — | Invalid payload rejected server-side |
| **Device image picker** | **MISSING** | `grep 'type="file"'` = 0 matches | file input + preview | **P1** | — | Selecting a device file shows a preview before save |
| **Image upload to storage** | **MISSING** | `UploadPublicFile` never called | `UploadPublicFile` → save `file_url` | **P1** | Picker | Reload keeps the image; URL is permanent |
| Multiple images | MISSING | `Product.image` is a single string | `images[]` + gallery | P2 | Upload | ≥3 images per product, reorderable |
| Image replace / delete | MISSING | — | per-image controls | P1 | Upload | Removing the last image falls back to the branded tile |
| Image type/size validation | MISSING | no upload code | client + server guard | P1 | Upload | Rejects non-image and >5 MB with a clear message |
| Image processing (crop/resize) | MISSING | — | optional crop UI | P3 | Upload | Output ≤ 1200 px, WebP |
| SKU / barcode | MISSING | not in `Product.jsonc` | fields + uniqueness | P2 | — | Duplicate SKU rejected |
| Cost price / margin | MISSING | not in `Product.jsonc` | field | P2 | — | Profit report reconciles |
| Brand / country of origin | MISSING | not in schema | fields | P3 | — | Shown on product page |
| Per-product discount | MISSING | only `Promotion` banner | price rule engine | P1 | Coupons design | Discounted price applied server-side |
| Import / export (CSV/XLSX) | MISSING | — | import + export | P2 | — | Round-trip import of 100 rows without data loss |
| Bulk edit / bulk archive | MISSING | row-level actions only | multi-select toolbar | P2 | — | 50 products updated in one action |

## 3. Admin — Categories

| Feature | Current Status | Evidence | Missing Work | Priority | Dependencies | Acceptance Criteria |
|---|---|---|---|---|---|---|
| Category list + toggle active | IMPLEMENTED & VERIFIED | `admin.categories.jsx` | — | — | — | Toggle persists |
| **Create category** | **BROKEN** | `CategoryInput` omits `slug` (`server-fns.js:400`); form sends it; zod strips it; entity requires it | add `slug` to validator | **P1** | — | New category saves **with** slug and appears in the product form |
| Edit category (name/emoji/active) | IMPLEMENTED & VERIFIED | `adminUpdateCategory` | slug edit | P2 | fix above | Changes persist |
| Delete category | IMPLEMENTED BUT PARTIAL | UI guard only; `adminDeleteCategory` deletes unconditionally | server-side "has products" check | P1 | — | Server refuses delete when products reference it |

## 4. Admin — Orders & Sales

| Feature | Current Status | Evidence | Missing Work | Priority | Dependencies | Acceptance Criteria |
|---|---|---|---|---|---|---|
| Order list + search + status filter | IMPLEMENTED & VERIFIED | `admin.orders.index.jsx` | pagination | P1 | — | 1000 orders paginate |
| Order detail (items, totals, address, timeline) | IMPLEMENTED & VERIFIED | `admin.orders.$orderId.jsx` | — | — | — | Every stored field renders |
| Status transitions + terminal lock | IMPLEMENTED & VERIFIED | `isValidStatusTransition`, `isTerminalStatus`; unit tests | — | — | — | Illegal transition returns 400 |
| Cancel + stock restore (once) | IMPLEMENTED & VERIFIED | `canRestoreStock`, `stockDeducted`; `inventory.test.js` | — | — | — | Second cancel cannot restore again |
| Assign order to employee/courier | MISSING | — | assignment field + UI | P2 | Employees module | Assignee visible on list and detail |
| Order change history / audit | MISSING | timeline is status-only | audit log | P2 | Audit log | Every status change shows actor + time |
| Overdue orders view | MISSING | — | SLA/age filter | P2 | — | Lists orders older than SLA and not terminal |
| Invoice (view / print / PDF) | MISSING | — | invoice entity or render | P1 | Tax config | Invoice totals equal order totals; VAT shown |
| Refund | MISSING | cancel restores stock only | refund record + gateway reversal | P1 | Payments | Refund is recorded, capped at paid amount |
| Payment status | MISSING | no payment exists | payment intent/status | P0 | Payments | Order shows paid/unpaid/failed from the provider |
| Customer notes | MISSING | `notes` field exists, never written | admin note + customer note | P3 | — | Note persists and is attributable |

## 5. Admin — Inventory

| Feature | Current Status | Evidence | Missing Work | Priority | Dependencies | Acceptance Criteria |
|---|---|---|---|---|---|---|
| Stock levels + status tones | IMPLEMENTED & VERIFIED | `admin.inventory.jsx` | — | — | — | Matches `Product.stock` |
| Movement ledger (deduct/restore/adjust) | IMPLEMENTED & VERIFIED | `StockMovement` + `buildMovement`; unit tests | — | — | — | before→after chain is consistent |
| Manual stock adjustment | **BACKEND ONLY** | `admin_adjust` enum exists; **no server function creates it** | adjustment form + server fn | **P1** | — | Adjustment writes a movement with actor + reason |
| Stocktake / count | MISSING | — | count session | P2 | Adjustment | Variance report |
| Wastage / damaged stock | MISSING | — | movement type | P2 | Adjustment | Wastage reduces stock and is reportable |
| Expiry tracking | IMPLEMENTED BUT PARTIAL | `expiryDate` shown on dashboard | expiry action (discount/remove) | P2 | — | Expired products excluded from sale |
| Low-stock alerting | UI ONLY | dashboard list only | notification | P2 | Notifications | Alert fires once per threshold crossing |
| Warehouse / transfers | MISSING | single `stock` number | warehouse entity | P3 | — | Transfer moves stock between locations atomically |
| Inventory cost valuation | MISSING | no cost field | cost + valuation | P3 | Product cost | Inventory value = Σ(qty × cost) |
| Movement pagination | MISSING | `limit: 50` | cursor | P2 | — | Older movements reachable |

## 6. Admin — Customers

| Feature | Current Status | Evidence | Missing Work | Priority | Dependencies | Acceptance Criteria |
|---|---|---|---|---|---|---|
| Customer records | MISSING | no entity | `Customer` or per-user order index | **P1** | Real auth | Customer created/updated on first order |
| Order history per customer | MISSING | orders anonymous | `customerId` on Order | **P1** | Customer | All orders for a customer listed |
| Lifetime value / repeat flag | MISSING | — | aggregate | P2 | Customer | LTV = Σ delivered totals |
| Complaints | MISSING | — | ticket entity | P2 | Customer | Complaint linked to order + status |
| Account management | UI ONLY | `DemoAuthProvider` localStorage mock | real auth + profile edit | **P0** | Platform auth | Verified identity; no mock login in production |

## 7. Admin — Employees & Roles

| Feature | Current Status | Evidence | Missing Work | Priority | Dependencies | Acceptance Criteria |
|---|---|---|---|---|---|---|
| Staff accounts | MISSING | only built-in admin/user | staff records / invites | P2 | Platform auth | Admin can invite and deactivate |
| Granular permissions per module | MISSING | binary admin gate | permission matrix | P2 | Staff | A "catalog editor" cannot touch orders or refunds |
| Activity log per employee | MISSING | — | audit log | P2 | Audit log | Every privileged write attributed |
| Deactivation / revoke | MISSING | role change only | deactivate flow | P2 | Staff | Deactivated staff get 403 immediately |
| Unauthorized-access prevention | IMPLEMENTED & VERIFIED | `requireAdmin` (401/403) + RLS admin | — | — | — | Non-admin gets 403 on every admin fn |

## 8. Admin — Delivery

| Feature | Current Status | Evidence | Missing Work | Priority | Dependencies | Acceptance Criteria |
|---|---|---|---|---|---|---|
| Global delivery fee (stored) | IMPLEMENTED & VERIFIED | `StoreSettings.deliveryFeeHalalas`, validated + tested | — | — | — | Saves and reloads |
| **Delivery fee applied at checkout** | **BROKEN** | `server-fns.js:185` uses `data.deliveryFeeHalalas` from browser | read settings server-side | **P0** | — | Client-sent fee is ignored; tampering has no effect |
| **Minimum order enforced** | **MISSING** | `minOrderHalalas` never read by checkout | server check | **P0** | — | Order below minimum rejected with 400 |
| Free-delivery threshold | IMPLEMENTED BUT PARTIAL | hardcoded `DELIVERY.freeOverHalalas` in demoData | move to settings | P1 | — | Threshold editable by admin and enforced |
| Delivery zones + per-zone fee | MISSING | — | zone entity | P2 | — | Fee resolves from address zone |
| Couriers / drivers | MISSING | — | courier records | P2 | Employees | Orders assignable to a courier |
| Delivery slots / scheduling | MISSING | — | slot config | P2 | Zones | Customer picks a valid slot |
| Delivery proof / failure states | MISSING | — | proof + failure status | P2 | Courier | Failed delivery is recorded and re-attemptable |

## 9. Admin — Promotions & Coupons

| Feature | Current Status | Evidence | Missing Work | Priority | Dependencies | Acceptance Criteria |
|---|---|---|---|---|---|---|
| Promo banner CRUD | IMPLEMENTED & VERIFIED | `admin.promotions.jsx` + validators + tests | — | — | — | Saves, toggles, deletes |
| Promo banner on storefront | IMPLEMENTED & VERIFIED | `PromoCarousel` + `listActivePromotions` | — | — | — | Active promos render |
| **Discount actually applied to prices** | **MISSING** | `discountPercent` is banner text only | pricing rule engine | **P1** | — | Cart total reflects the discount server-side |
| Coupon codes | MISSING | no entity | `Coupon` entity + redemption | P1 | — | Code applies once per limit; invalid code rejected |
| Coupon usage limits | MISSING | — | per-code + per-customer counters | P1 | Coupon | Limit enforced server-side |
| Coupon min-order | MISSING | — | rule | P1 | Coupon | Below-minimum coupon rejected |
| Stacking rules | MISSING | — | exclusivity policy | P2 | Coupon | Two non-stackable discounts never combine |

## 10. Admin — Reports & Analytics

| Feature | Current Status | Evidence | Missing Work | Priority | Dependencies | Acceptance Criteria |
|---|---|---|---|---|---|---|
| Sales report | MISSING | — | report route + aggregate | P2 | — | Range totals reconcile with orders |
| Profit report | MISSING | no cost data | COGS model | P2 | Product cost | Margin per product/category |
| Inventory report | MISSING | — | report | P2 | — | Valuation + movement summary |
| Best sellers | MISSING | — | aggregate | P2 | — | Top-N by units/revenue |
| Returns & cancellations report | MISSING | — | report | P2 | Refund | Cancellation rate + value |
| Employee performance | MISSING | — | report | P3 | Employees | Per-staff handled orders |
| Delivery performance | MISSING | — | report | P3 | Delivery | On-time %, failures |
| Export Excel / PDF | MISSING | — | export | P2 | Reports | Export matches on-screen figures |

## 11. Admin — Store Settings

| Feature | Current Status | Evidence | Missing Work | Priority | Dependencies | Acceptance Criteria |
|---|---|---|---|---|---|---|
| Store identity (name/logo/contact/hours/address) | IMPLEMENTED & VERIFIED | `StoreSettingsForm` + `adminUpdateStoreSettings` + RLS admin + 8 tests | logo upload | P1 | Upload | Saves, reloads, admin-only |
| Open/closed flag | IMPLEMENTED BUT PARTIAL | stored + toggle | enforce at checkout | P1 | — | Closed store rejects new orders |
| Min order / delivery fee storage | IMPLEMENTED & VERIFIED | fields + validation | enforcement (see §8) | P0 | — | — |
| Tax / VAT config | MISSING | no tax fields | tax rate + inclusive flag | P1 | — | Invoice shows VAT breakdown |
| Payment methods config | UI ONLY | hardcoded `PAYMENT_METHODS` | settings-driven list | P1 | Payments | Only enabled methods appear |
| Order settings (auto-confirm, SLA) | MISSING | — | settings | P2 | — | Behaviour follows the setting |
| Notification settings (store-side) | MISSING | customer prefs only | admin alert prefs | P2 | Notifications | Alerts route to chosen channel |
| Settings loading/error + unsaved guard | IMPLEMENTED & VERIFIED | dirty tracking + `beforeunload` | — | — | — | Leaving with edits warns |
| Strip `updatedBy` from public read | BROKEN (minor) | `getStoreSettings` spreads full record | omit field | P2 | — | Anonymous response has no admin id |

## 12. Checkout & Business Rules

| Feature | Current Status | Evidence | Missing Work | Priority | Dependencies | Acceptance Criteria |
|---|---|---|---|---|---|---|
| Cart (add/qty/remove/clear, persisted) | IMPLEMENTED & VERIFIED | `cartContext.jsx`, `cartUtils.js` + 17 tests | — | — | — | Survives reload |
| Price snapshot at add-time | IMPLEMENTED & VERIFIED | line stores `product` snapshot | — | — | — | Price consistent through checkout |
| Server-side re-pricing | IMPLEMENTED & VERIFIED | `validateAndPriceItems` + 15 tests | — | — | — | Client price tampering ignored |
| Quantity step validation | IMPLEMENTED & VERIFIED | `validateQuantity` + tests | — | — | — | 0.7 kg on a 0.5 step rejected |
| Availability check | IMPLEMENTED & VERIFIED | inactive/out-of-stock rejected server-side | — | — | — | Unavailable item blocks the order |
| Atomic stock decrement | IMPLEMENTED & VERIFIED (logic) / NOT VERIFIED (live atomicity) | conditional `updateMany` + compensation | concurrency probe | P1 | — | Two racing orders: exactly one succeeds |
| Order creation | IMPLEMENTED & VERIFIED | `placeOrder` via service role | — | — | — | Order persisted with server totals |
| **`Order.create` RLS** | **BROKEN** | `Order.jsonc:118` `"create": {}` | admin-only create | **P0** | — | Anonymous SDK create returns 403 |
| Idempotency | IMPLEMENTED BUT PARTIAL | pre-check only, no unique index | unique constraint or post-create sweep | P1 | — | Double submit yields one order |
| **Delivery fee server-side** | **BROKEN** | `server-fns.js:185` | server-computed fee | **P0** | — | Fee cannot be influenced by the client |
| **Minimum order** | **MISSING** | not read | server check | **P0** | — | Sub-minimum order rejected |
| Discount / coupon application | MISSING | — | pricing engine | P1 | Coupons | Total = server-computed after discount |
| Final totals / rounding | IMPLEMENTED & VERIFIED | integer halalas, `money.js` + 18 tests | — | — | — | No float drift |
| Customer name/phone capture | MISSING | checkout never sends them | fields + required | P1 | — | Order always has a contact |
| Address book | UI ONLY | hardcoded `DEMO_ADDRESSES`; "add" is a toast | real addresses per customer | P1 | Customer | Customer manages own addresses |
| Payment capture | **MISSING** | no `base44.payments`/Stripe; UI says "وضع تجريبي" | payment integration | **P0** | — | Order only marked placed after verified payment |
| Tax line on order | MISSING | no VAT fields | tax config + snapshot | P1 | Tax config | VAT shown and stored per order |
| Invoice | MISSING | — | invoice record/render | P1 | Tax | Invoice matches order |
| Cancellation + restore | IMPLEMENTED & VERIFIED | `adminUpdateOrderStatus` + tests | — | — | — | Stock restored once |
| Refund | MISSING | — | refund flow | P1 | Payments | Refund recorded and reversible |
| Order confirmation page | UI ONLY | reads localStorage `state` | read order from server | P1 | Customer | Confirmation survives reload and works on another device |

## 13. Storefront & Customer Account

| Feature | Current Status | Evidence | Missing Work | Priority | Dependencies | Acceptance Criteria |
|---|---|---|---|---|---|---|
| Home (real products/categories/promos) | IMPLEMENTED & VERIFIED | `_fresh/index.jsx` loaders | fix hardcoded section links | P2 | — | Section links target the right category |
| Categories / category page | IMPLEMENTED & VERIFIED | `categories.jsx`, `category.$categoryId.jsx` | — | — | — | Lists only active products |
| Product detail | IMPLEMENTED & VERIFIED | `product.$productId.jsx` | multiple images | P2 | Upload | Gallery renders |
| Search | IMPLEMENTED BUT PARTIAL | `search.jsx` filters one 500-item page client-side | server search | P2 | — | Search works across the full catalogue |
| Favourites | IMPLEMENTED BUT PARTIAL | device-local context | account-synced | P3 | Real auth | Favourites follow the user |
| "My orders" | UI ONLY | `ordersContext` localStorage seeded with `DEMO_ORDERS` | server query by customer | P1 | Customer | Real order history, no seeded demo orders |
| Order detail (customer) | UI ONLY | localStorage lookup | server fetch by id + ownership | P1 | Customer | Buyer can read own order only |
| Notifications page | UI ONLY | static `NOTIFS` array | real notifications | P2 | Notifications | Reflects actual events |
| Notification delivery | MISSING | preferences saved only | email/SMS/push | P2 | — | Preference honoured |
| Customer login | **BROKEN (mock)** | `DemoAuthProvider`: any email/password accepted | real auth | **P0** | Platform auth | Invalid credentials rejected |
| Customer registration | **BROKEN (mock)** | same | real registration + verification | **P0** | Platform auth | Email verified before order |
| Forgot / reset password | IMPLEMENTED BUT PARTIAL | routes exist; boilerplate is English; no real customer accounts | translate + real accounts | P1 | Real auth | Arabic flow works for a real account |
| MFA | NOT VERIFIED | boilerplate components exist, not wired to the custom login | wire if required | P3 | Real auth | MFA challenge completes |
| Profile | IMPLEMENTED BUT PARTIAL | `profile.jsx` mixes demo auth + real admin link | unify identity | P1 | Real auth | One identity across store and admin |

## 14. Legal & Policies

| Feature | Current Status | Evidence | Missing Work | Priority | Dependencies | Acceptance Criteria |
|---|---|---|---|---|---|---|
| About / Contact / FAQ | MISSING | no routes | pages + admin editing | **P1** | — | Reachable from footer |
| Terms & Conditions | MISSING | — | page + version | **P0** | Legal review | Linked at checkout; version stored per order |
| Privacy Policy (PDPL) | MISSING | — | page + data map | **P0** | Legal review | Covers lawful basis, retention, rights, processors |
| Cookie Policy | MISSING | no cookie banner | page (only if cookies used) | P2 | Consent decision | Matches actual cookies |
| Shipping & Delivery policy | MISSING | — | page | **P1** | — | Matches configured fees/zones |
| Returns & Refunds policy | MISSING | — | page | **P1** | Refunds | Matches refund flow |
| Order cancellation policy | MISSING | — | page | P1 | — | Matches status rules |
| Complaints & suggestions | MISSING | — | form + inbox | P2 | Customer | Submissions are tracked |
| Merchant info (legal name, CR) | MISSING | — | admin fields + footer | **P0** | Legal review | Displayed on site and invoice |
| VAT / tax info | MISSING | — | admin fields + footer | **P0** | Tax config | VAT number displayed |

## 15. AI Staff

| Feature | Current Status | Evidence | Missing Work | Priority | Dependencies | Acceptance Criteria |
|---|---|---|---|---|---|---|
| AI staff system (any part) | MISSING | no `base44/agents/`; `ai.server.js` unused | full architecture | P3 | Phases 0–6 | See roadmap §AI Staff |
| Task queue / approvals / audit | MISSING | — | entities + UI | P3 | AI staff | Every run logged; sensitive writes need approval |

## 16. Security, Performance, Quality

| Feature | Current Status | Evidence | Missing Work | Priority | Dependencies | Acceptance Criteria |
|---|---|---|---|---|---|---|
| Admin middleware on all admin fns | IMPLEMENTED & VERIFIED | 18/18 `middleware([requireAdmin])` | — | — | — | Non-admin → 403 |
| RLS admin on writes | IMPLEMENTED & VERIFIED | 6/6 entities | — | — | — | Direct SDK write as non-admin → denied |
| RLS on `Order.create` | BROKEN | open create | lock down | **P0** | — | Anonymous create denied |
| Server-side validation | IMPLEMENTED BUT PARTIAL | zod everywhere; fees trusted | validate money rules | P0 | — | No client value trusted for money |
| Rate limiting | MISSING | public `placeOrder` writes | throttle | P1 | — | Abuse bounded |
| Audit log (admin actions) | MISSING | stock movements only | audit entity + writes | P2 | — | Every privileged write logged |
| XSS | IMPLEMENTED & VERIFIED | no user `dangerouslySetInnerHTML` | — | — | — | — |
| CSRF | IMPLEMENTED & VERIFIED | token-based SDK | — | — | — | — |
| Secrets in frontend | IMPLEMENTED & VERIFIED | none | — | — | — | — |
| Unit tests | IMPLEMENTED & VERIFIED | 97/97 pass | — | — | — | Stays green |
| Integration / RLS / server-fn / UI tests | MISSING | none | add suites | P1 | — | RLS + order flow covered |
| Build | IMPLEMENTED & VERIFIED | exit 0 | — | — | — | — |
| Lint | BROKEN (1 error) | `cartContext.jsx:16` | remove dead return | P2 | — | `npm run lint` exit 0 |
| Route splitting / lazy | MISSING | no `lazy()` | split admin + heavy deps | P2 | — | Initial admin JS ≤ 250 KB gzip |
| Pagination | MISSING | `limit: 500` everywhere | cursor pagination | P2 | — | Lists page through |
| Skeletons | MISSING | 1 of 30 routes | pending components | P2 | — | No blank flash on navigation |
| Dead Django-era scaffolding | BROKEN (hygiene) | `src/lib/api/*` comments reference Django; `ai.server.js` unused | delete or repurpose | P2 | — | No foreign-backend references remain |
| Live click-through | NOT VERIFIED | not performed | manual QA pass | P0 | — | Documented pass per critical flow |
