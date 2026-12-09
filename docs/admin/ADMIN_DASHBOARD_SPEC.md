# FRESH — Central Admin ERP Dashboard Specification (Phase 1 Gap Analysis & Target Spec)

**Audit Date:** 2026-12-08  
**Current Routes Inspected:** `src/routes/admin.jsx`, `admin.index.jsx`, `admin.products.*`, `admin.categories.jsx`, `admin.orders.*`, `admin.inventory.jsx`, `admin.promotions.jsx`, `_fresh/settings.jsx`.

---

## 1. Current State vs 24 Required ERP Modules

| # | Required ERP Module | Current Status | Evidence / Gap |
|---|---|---|---|
| 1 | **Executive Dashboard (Real KPIs)** | `PARTIAL` | `/admin` (`admin.index.jsx`) shows basic totals, low/out-of-stock, expiring (3 days), 5 recent orders. **Missing:** Today/Week/Month sales, AOV, Gross/Net Profit, Top Products, Sales charts, Overdue orders, Date filters, Pending Tasks. |
| 2 | **Products & Catalog (SKU, Cost, Multi-image, Origin, Weighted)** | `PARTIAL` | `/admin/products` has CRUD + search + active toggle. **Missing:** SKU, Barcode, Cost Price, Origin, Brand, Multi-image upload (URL input only), Bulk edit, CSV/XLSX import/export. |
| 3 | **Categories** | `PARTIAL / DEFECT` | `/admin/categories` exists. **Defects:** `CategoryInput` strips `slug` (`server-fns.js:412`), `adminDeleteCategory` has no server-side product check. |
| 4 | **Inventory (Actual/Reserved/Available)** | `PARTIAL` | `/admin/inventory` is read-only + `StockMovement` feed. **Missing:** `Actual/Reserved/Available` split, manual adjustment UI (`admin_adjust` unused), stocktake, low-stock threshold alerts. |
| 5 | **Batches & Expiry / FIFO** | `MISSING` | Only single `Product.expiryDate` field; no batch codes, FIFO allocation, quarantine, or expired sale block. |
| 6 | **Waste / Spoilage Tracking** | `MISSING` | No spoilage/damaged movement type, UI, or loss valuation report. |
| 7 | **Suppliers** | `MISSING` | No entity, UI, CR/VAT info, or payment terms. |
| 8 | **Purchase Orders & Receiving** | `MISSING` | No PO workflow (`draft -> approved -> received -> batch creation`). |
| 9 | **Orders & Operations (11-State Workflow)** | `PARTIAL` | `/admin/orders` supports 6 statuses + guarded transitions + atomic restore on cancel. **Missing:** `PICKING`, `READY`, `ASSIGNED_TO_DRIVER`, `RETURNED`, `REFUNDED`, courier assignment, SLA overdue alerts, pagination. |
| 10 | **Payments** | `MISSING` | No payment records, intent statuses, reconciliation, or gateway dashboard. |
| 11 | **Invoices & Tax (VAT 15%)** | `MISSING` | No VAT fields, invoice numbering, ZATCA QR TLV, or printable PDF invoice. |
| 12 | **Refunds & Partial Returns** | `MISSING` | Cancel restores stock only; no money reversal or partial refund ledger. |
| 13 | **Delivery Zones & Scheduling** | `MISSING` | Flat store-wide delivery fee only; no zones, polygons, or time slots. |
| 14 | **Drivers & Dispatch** | `MISSING` | No drivers module, dispatch board, or delivery proof / failed reason. |
| 15 | **Customers & Addresses** | `MISSING` | No customer CRM, LTV, repeat flag, order history, or real addresses. |
| 16 | **Complaints & Support Tickets** | `MISSING` | No complaint entity or support inbox. |
| 17 | **Coupons & Discounts** | `MISSING` | Promotions are banner-only (`discountPercent` never modifies cart prices); no coupons. |
| 18 | **Banners & Marketing Promotions** | `PARTIAL` | `/admin/promotions` CRUD works for banners; lacks real pricing rules. |
| 19 | **Employees & Roles (10 RBAC Roles)** | `MISSING` | Binary `admin`/`user` only; no staff directory, invite, deactivate, or role matrix. |
| 20 | **Branches & Warehouses** | `MISSING` | Single global catalog/stock assumed; no branch or warehouse isolation. |
| 21 | **Financial & Operational Reports + Export** | `MISSING` | No report screens or CSV/XLSX/PDF export (unused `recharts`/`jspdf`/`html2canvas` in `package.json`). |
| 22 | **Notifications Center** | `MISSING` | Static 3-item array on storefront `/notifications`; no admin alert rules or delivery. |
| 23 | **Audit Logs** | `MISSING` | `StockMovement` only; no admin action audit viewer. |
| 24 | **Legal Pages, Settings & Supervised AI Staff** | `PARTIAL` | `/settings` manages basic store identity/fee/min-order; **missing** Legal/CR/VAT editor and supervised AI Staff approval queue. |

---

## 2. Role & Permission Matrix (Target 10 Roles)

1. `SUPER_ADMIN`: Global cross-branch access, system settings, RBAC, AI Staff kill-switch & approvals.
2. `BRANCH_MANAGER`: Full branch operations (`orders`, `inventory`, `drivers`, `refunds <= limit`, `staff` within branch).
3. `OPERATIONS_MANAGER`: Order flow (`CONFIRMED -> PICKING -> READY -> ASSIGNED_TO_DRIVER`), overdue SLA monitoring, dispatch.
4. `INVENTORY_MANAGER`: Products, batches/FIFO, stock adjustments, stocktake, spoilage/waste, expiry quarantine.
5. `PURCHASING_MANAGER`: Suppliers, purchase orders, goods receiving into batches.
6. `FINANCE_MANAGER`: Payments, VAT/invoices, refunds approval, financial/COGS profit reports, exports.
7. `SUPPORT_AGENT`: Customer lookup, read orders, complaints/tickets, propose partial refunds (needs `FINANCE_MANAGER`/`BRANCH_MANAGER` approval).
8. `CONTENT_MANAGER`: Categories, product copy/images, promotions, banners, legal pages (cannot change financials/stock/orders).
9. `DRIVER`: View assigned deliveries (`ASSIGNED_TO_DRIVER`, `OUT_FOR_DELIVERY`), submit proof/delivered/failed status via ABAC (`driver_id = self`).
10. `CUSTOMER`: Storefront browsing, own cart/addresses/orders/invoices/complaints (`customer_id = self`).

---

## 3. Data Integrity & UX Requirements for Phase 2+
- **Zero Fake KPIs:** Every KPI must query PostgreSQL aggregates (`COALESCE(SUM(...), 0)`) and display empty/zero states cleanly (`0.00 ر.س`) when no paid orders exist.
- **Responsive + Bilingual RTL/LTR:** Desktop collapsible sidebar + mobile drawer (`AdminLayout.jsx`), semantic CSS tokens (`bg-card`, `text-foreground`, `bg-brand`), logical Tailwind utilities (`ms-*`, `me-*`, `ps-*`, `pe-*`, `text-start`), keyboard focus rings, skeleton `pendingComponent` and scoped `errorComponent` on every admin route.
- **Lazy Route Splitting:** Split heavy admin chart/table/editor routes (`recharts`, `jspdf`) out of the storefront bundle.
