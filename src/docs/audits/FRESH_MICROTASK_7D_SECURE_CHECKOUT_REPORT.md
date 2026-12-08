# FRESH Base44 — Micro Task 7D
## Secure Checkout & Server-Authoritative Order Creation

**Type:** Focused P0 security remediation
**Mode:** Inspect → Implement → Test → Report
**Date:** 2026-11-20
**Scope:** order creation authority, delivery fee, minimum order, totals. Nothing else.
**Not touched:** theme, Settings UI, Admin Dashboard, payments, customer accounts, image upload, AI Staff, legal pages.

---

## 1. Vulnerabilities remediated

| # | Vulnerability (before) | Severity | Status |
|---|---|---|---|
| V1 | `Order.create` RLS was open (`{}`), so any visitor could create an Order directly through the public SDK with arbitrary totals/status | P0 | **FIXED** |
| V2 | The delivery fee was taken from `data.deliveryFeeHalalas` sent by the browser; sending `0` gave free delivery | P0 | **FIXED** |
| V3 | `StoreSettings.deliveryFeeHalalas` was never read by checkout (the fee came from a hardcoded demo constant) | P0 | **FIXED** |
| V4 | The minimum order was never enforced anywhere | P0 | **FIXED** |
| V5 | Client-supplied subtotal/total/line totals were accepted in the request schema (recomputed for items, but the fee and grand total were trusted) | P0 | **FIXED** |
| V6 | Order status was hardcoded on the server, but the open `Order.create` path let a client set any status | P0 | **FIXED** |

Nothing about the *existing* stock engine was weakened: the conditional atomic decrement, the compensation on partial failure, the movement audit and the cancellation restore are unchanged.

---

## 2. Files, entities and policies changed

### Entities / policies
| File | Change |
|---|---|
| `base44/entities/Order.jsonc` | `rls.create` changed from `{}` (open) to `{ "user_condition": { "role": "admin" } }`. Read/update/delete already admin-only and unchanged. |
| `base44/entities/StoreSettings.jsonc` | Added optional `freeDeliveryOverHalalas` (number, halalas). Backward compatible: absent records fall back to the default. No other field changed. |

### Application code
| File | Change |
|---|---|
| `src/lib/storeRules.js` | **NEW.** Pure rules: `resolveDeliveryFee(subtotal, settings)`, `resolveMinimumOrder(settings)`. No client input parameters. |
| `src/lib/inventory.js` | Added `INITIAL_ORDER_STATUS`, `computeOrderTotals(pricedItems, settings)`, `buildOrderPayload({...})`. `computeTotals` kept untouched for its existing tests. |
| `src/lib/cartUtils.js` | `computeDeliveryFee` now delegates to `resolveDeliveryFee` with the store defaults; the hardcoded demo constant import was removed. |
| `src/lib/demoData.js` | Removed the now-duplicated `DELIVERY` constant (single source of truth). |
| `src/lib/adminValidation.js` | `DEFAULT_STORE_SETTINGS.freeDeliveryOverHalalas = 10000`; optional validation for the new field. |
| `src/lib/server-fns.js` | `OrderInput` reduced to `items[{productId, quantity}]` + contact/address. Added `readStoreSettings()`. `placeOrder` now resolves the fee and minimum from settings **before** touching stock, and creates the order from `buildOrderPayload`. `getStoreSettings` reuses `readStoreSettings`. |
| `src/routes/_fresh/checkout.payment.jsx` | Loads store settings; displays the authoritative total; sends only `items`, address, payment method and idempotency key; surfaces the server error message. |
| `src/routes/_fresh/checkout.review.jsx` | Loads store settings; displays the authoritative fee and total. |
| `src/lib/__tests__/checkoutSecurity.test.js` | **NEW.** 16 security tests. |

---

## 3. Protection mechanism: before vs after

### 3.1 Who may create an order

**Before**
```
Browser (anon) ──SDK──> base44.entities.Order.create({ status:"delivered", totalHalalas: 999999 })
                        └─ allowed by RLS create:{} ──> order exists, no repricing, no stock, no idempotency
```
**After**
```
Browser (anon) ──SDK──> Order.create  ✗ 403 (create requires role=admin)

Browser ──> placeOrder server function
              ├─ service role writes the Order (bypasses RLS by design)
              ├─ prices every line from the Product entity
              ├─ resolves fee + minimum from StoreSettings
              └─ status is the constant "placed"
```
The legitimate path was not broken: `placeOrder` already wrote with `asServiceRole` (`server-fns.js:173`, `:269`), which is unaffected by the RLS change.

### 3.2 Delivery fee

**Before:** `computeTotals(pricedItems, data.deliveryFeeHalalas)` — the browser chose the fee; the admin setting was ignored.

**After:** `computeOrderTotals(pricedItems, settings)` where `settings = await readStoreSettings(admin)`. The function signature has **no parameter** for a client fee (`computeOrderTotals.length === 2`, asserted in a test), so a tampered value cannot reach the calculation. The fee is a non-negative integer clamped from the saved setting, with the free-delivery threshold also server-side.

### 3.3 Minimum order

**Before:** not checked anywhere.

**After:** checked immediately after pricing and **before** the first stock decrement:
```js
const totals = computeOrderTotals(pricedItems, settings);
if (!totals.meetsMinimum) throw Object.assign(new Error(totals.error), { status: 400, code: "MIN_ORDER" });
```
A rejected order therefore creates no order, writes no movement and deducts no stock.

### 3.4 Totals and status

**Before:** the request schema accepted `subtotalHalalas`, `deliveryFeeHalalas`, `totalHalalas` and per-item `lineTotalHalalas`.

**After:** those keys are gone from `OrderInput` entirely (zod strips anything the schema does not declare). `buildOrderPayload` builds the entity payload from server values only and hardcodes `status: INITIAL_ORDER_STATUS ("placed")`. A `status` or `totalHalalas` in the request is ignored by construction — proven by a test that passes `{ status: "delivered", totalHalalas: 1 }` and still gets `placed` and the server total.

---

## 4. Tests performed and the result of each

### 4.1 The 11 mandatory security cases

| # | Required case | Test / evidence | Result |
|---|---|---|---|
| 1 | Direct SDK Order create from a normal client is rejected | `Order.jsonc` `rls.create` now requires `role: admin`; `placeOrder` writes with the service role. **Static policy verification** (no live non-admin token available in this environment). | **PASS (static)** — live denial not executed, see §6 |
| 2 | Sending a zero delivery fee does not change the fee | `checkoutSecurity.test.js` → "applies the configured fee when a client sends zero" | **PASS** |
| 3 | Sending a lower fee is rejected or ignored | "takes no parameter for a client fee (signature is items + settings only)" + "ignores any extra client-supplied fee passed as a third argument" | **PASS** |
| 4 | A fake total has no effect | "computes the total from server prices + configured fee" (passes `totalHalalas: 1`) | **PASS** |
| 5 | Below-minimum order is rejected | "rejects a subtotal below the minimum with a clear message" + "accepts exactly the minimum" + "compares the minimum against the subtotal, not the delivered total" | **PASS** |
| 6 | The client cannot set the order status | "assigns the server status and discards a client-supplied one" (`status:"delivered"` → `placed`); `OrderInput` declares no status | **PASS** |
| 7 | Inactive product is rejected | "rejects an inactive product" | **PASS** |
| 8 | Quantity above stock is rejected | "rejects a quantity above available stock" | **PASS** |
| 9 | Order-create failure leaves no inconsistent stock | Compensation loop in `placeOrder` (`:272-278`) restores every decremented line. **Requires a DB to exercise** — logic unchanged from the audited version. | **NOT EXECUTED** (§6) |
| 10 | Repeating the same idempotency key creates no duplicate | Pre-check `Order.filter({ idempotencyKey })` (`:177-183`). **Requires a DB.** | **NOT EXECUTED** (§6) |
| 11 | The legitimate order path still works after the RLS lockdown | "always includes the required Order fields, with server money" (payload satisfies the entity contract) + code proof that the write uses `asServiceRole`. | **PASS (static + payload test)** |

### 4.2 Additional tests executed

| Test | Result |
|---|---|
| Malformed configured fee (`-100`, `"abc"`, `12.7`) is clamped, not trusted | PASS |
| Free delivery only at the configured threshold (9000 → fee, 10000 → 0) | PASS |
| No minimum when configured as `0` | PASS |
| Missing settings fall back to documented defaults | PASS |
| Unknown product rejected | PASS |

### 4.3 Regression suite (previous work)

All pre-existing suites re-run unchanged: `money`, `cartUtils`, `inventory`, `adminValidation`, `storeSettings`, `preferences`, `api`. **No regressions.** The two `computeTotals` tests still pass because that helper was intentionally left intact.

---

## 5. Test counts

| Category | Executed | Passed | Failed | Skipped / Not executed |
|---|---|---|---|---|
| Unit — new checkout security suite | 16 | **16** | 0 | 0 |
| Unit — pre-existing suites | 97 | **97** | 0 | 0 |
| **Unit total** | **113** | **113** | **0** | **0** |
| Integration (DB) | 0 | — | — | 2 scenarios (#9 compensation, #10 idempotency) |
| Entity / RLS | 0 | — | — | 1 scenario (#1 direct create denial) |
| Server function (HTTP-level) | 0 | — | — | not run |
| UI / click-through | 0 | — | — | not run |
| Build | 1 | **1** | 0 | 0 |
| Lint | 1 | 0 | **1 (pre-existing, out of scope)** | 0 |

### Build
```
npm run build  →  vite build  →  exit 0
```

### Lint
```
src/lib/cartContext.jsx:16  error  Unreachable code  no-unreachable
```
This is the **pre-existing** error recorded in the audit and **explicitly out of scope** for this task (it is in the cart context, not the checkout authority path). No new lint errors were introduced.

---

## 6. Residual risks and limitations

1. **RLS denial (#1) was verified statically, not live.** The policy is unambiguous, but a live negative test needs a signed-in non-admin token plus the published app. Verification procedure: sign in as a normal user, open the browser console, run `await window.base44.entities.Order.create({ status: "delivered", totalHalalas: 1 })` → expect a 403 "Permission denied for create". Repeat signed out.
2. **Compensation (#9) and idempotency (#10) need a DB.** Both are unchanged from the previously audited design; they were not re-exercised here.
3. **Idempotency race window remains.** The pre-check is not backed by a unique constraint, so two truly concurrent submissions with the same key could still both pass. Sequential repeats (the required case) are handled. Closing the race needs a unique index or a post-create duplicate sweep — a separate task.
4. **The cart page still shows a local estimate** (labelled "أسعار تقديرية"). The review and payment screens now show the authoritative fee from settings. If an admin changes the fee mid-session, the cart badge can differ from the review screen until the next navigation. The charged amount is always the server value.
5. **The displayed review subtotal comes from the add-time price snapshot**, not a fresh server quote. If a product price changes between adding to cart and ordering, the server prices the order with the current price; the customer could see a different total on the confirmation. Fixing that needs a server-side "quote" step (out of scope).
6. **`freeDeliveryOverHalalas` is not exposed in the Settings form** (the task forbids changing the Settings UI). It defaults to 10 000 halalas (the previous behaviour) and can be set through the admin server function.
7. **No payment processing** was added, as instructed. `paymentMethodId` remains a client choice stored on the order; it is not a payment record.
8. **`paymentMethodId` is only length-bounded**, not restricted to an enum of known methods. Low risk (it is a label, not money), but worth tightening when payments land.

---

## 7. Evidence that direct creation and tampering are blocked

**A. Direct order creation**
```
base44/entities/Order.jsonc
  "create": { "user_condition": { "role": "admin" } }
```
and the only writer is the server function using the privileged client:
```
src/lib/server-fns.js:173   const admin = context.getBase44().asServiceRole;
src/lib/server-fns.js:269   order = await admin.entities.Order.create(
src/lib/server-fns.js:270     buildOrderPayload({ pricedItems, totals, input: data, code, timeline })
```

**B. No client money in the request**
```
src/lib/server-fns.js:109-121
  OrderInput = { items: [{ productId, quantity }], customerName?, customerPhone?,
                 addressLabel?, addressDetails?, city?, paymentMethodId?, idempotencyKey? }
```
No `subtotalHalalas`, `deliveryFeeHalalas`, `totalHalalas`, `lineTotalHalalas`, or `status`.

**C. Fee and minimum resolved server-side**
```
src/lib/server-fns.js:203   const settings = await readStoreSettings(admin);
src/lib/server-fns.js:204   const totals = computeOrderTotals(pricedItems, settings);
src/lib/server-fns.js:205   if (!totals.meetsMinimum) throw ... code: "MIN_ORDER"
```

**D. Executed proofs (16/16)**
```
✓ security 1/2/3 — delivery fee cannot come from the client (5 tests)
✓ security 4     — a fake client total has no effect
✓ security 5     — minimum order is enforced (4 tests)
✓ security 6     — the client cannot choose the order status
✓ security 7/8   — inactive products and over-stock are rejected (3 tests)
✓ security 11    — the legitimate server payload satisfies the entity contract
✓ settings fallback — documented defaults (1 test)
```
Full run: `Test Files 8 passed (8) · Tests 113 passed (113)`.

---

## 8. Acceptance criteria check

| Criterion | Result |
|---|---|
| An order can no longer be created with customer privileges | ✅ `Order.create` requires admin; only `placeOrder` (service role) writes |
| Delivery fee and minimum order computed and enforced by the server | ✅ resolved from `StoreSettings` in `placeOrder` |
| Final total is server-authoritative | ✅ `computeOrderTotals` from server prices + server fee |
| The client cannot force a status or bypass stock rules | ✅ no `status` in the input; status is a constant; stock validated + conditionally decremented |
| New security tests pass | ✅ 16/16 |
| Previous tests pass with no regression | ✅ 97/97 |
| Build passes | ✅ exit 0 |
| No unexplained new errors | ✅ only the pre-existing `cartContext.jsx:16` lint error (out of scope) |

---

*Stopping here as instructed. No further micro tasks were started.*
