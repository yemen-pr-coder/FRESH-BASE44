# FRESH — System Architecture (Phase 1 Audit & Target Design)

**Project:** FRESH ERP & E-Commerce Platform (Saudi Market — Fresh Produce)  
**Audit Date:** 2026-12-08  
**Current Phase:** Phase 1 — Audit & Foundation (Design Only; No DB Migration Executed Yet)

---

## 1. Current Discovered Stack

Direct inspection of `package.json`, `vite.config.js`, `wrangler.jsonc`, `src/start.js`, `src/router.jsx`, and `src/routes/__root.jsx` confirms the actual runtime stack:

| Layer | Discovered Technology | Version / Status | Evidence |
|---|---|---|---|
| Full-Stack Framework | **TanStack Start** (`@tanstack/react-start`) | `1.168.0` (pinned) | `package.json`, `src/start.js` |
| UI Runtime | **React / React DOM** | `^19.1.0` (Plain JS/JSX, no TS) | `package.json`, `jsconfig.json` |
| Routing & Data | **TanStack Router** + **TanStack Query v5** | `1.170.0` / `^5.84.1` | `src/router.jsx`, `src/lib/query-client.js` |
| SSR / Edge Runtime | **Cloudflare Vite Plugin (`workerd`)** | `^1.54.6`, `nodejs_compat` | `vite.config.js`, `wrangler.jsonc` |
| Legacy Platform Coupling | `@base44/sdk` + `@base44/vite-plugin` | `^0.8.65` / `^1.0.56` | `src/api/base44Client.js`, `src/routes/__root.jsx` |
| Styling & Components | **Tailwind CSS 3.4** + Radix Primitives (`shadcn/ui`) + `next-themes` | `^3.4.17` | `tailwind.config.js`, `src/index.css`, `src/components/ui/*` |
| Validation | **Zod** + custom pure validators | `~4.4.3` | `src/lib/server-fns.js`, `src/lib/adminValidation.js` |
| Testing & Linting | **Vitest** (`environment: "node"`) + ESLint 9 | `^2.1.9` / `^9.19.0` | `vitest.config.js`, `eslint.config.js` |
| Database | **NONE CONNECTED** (ephemeral `mockBase44.js` + `localStorage`) | Local mock only | `src/lib/mockBase44.js`, `src/lib/auth-middleware.js` |

### Framework Verdict
- **Keep TanStack Start + React 19 + TanStack Router + TanStack Query.** The routing, RPC server functions (`createServerFn`), request middleware (`src/start.js`), Zod validation, and pure domain helpers (`money.js`, `inventory.js`, `storeRules.js`, `adminValidation.js`) are clean, well-structured, and already pass 120 unit tests and `vite build`.
- **Plan incremental TypeScript adoption (`tsconfig.json`)** for new Phase 2+ backend/domain modules (DB schema, auth/RBAC, ERP engines) while keeping existing working JSX modules intact during transition.

---

## 2. Remnants & Legacy Scaffolding Found

1. **Base44 Runtime Coupling:**
   - `src/routes/__root.jsx:14,87` imports `<Base44Scripts />` from virtual module `base44:document`.
   - `vite.config.js:24-29` configures `@base44/vite-plugin`.
   - `src/lib/auth-middleware.js:17-21` checks `Base44-App-Id` request header -> `createClientFromRequest(request)`, falling back to `getLocalMockBase44(request)` when absent.
   - `src/api/base44Client.js:6-43` uses `createClient({ appId })` when `VITE_BASE44_APP_ID` is set, otherwise `fallbackAuth`.
   - `src/lib/ai.server.js` wraps `base44.asServiceRole.aiGateway.connection()` (unused anywhere).
   - `src/components/auth/*` (`LoginPage`, `RegisterPage`, `ForgotPasswordPage`, `ResetPasswordPage`, `ConsentPage`, `Mfa*`, `AuthGate`) are Base44 English boilerplate; only `forgot-password.jsx` and `reset-password.jsx` mount them, while `login.jsx` and `register.jsx` use `DemoAuthProvider`.
   - `base44/entities/*.jsonc` defines 7 entity JSON schemas (`StoreSettings.jsonc` is currently corrupted with a duplicate of `StockMovement.jsonc`).
2. **Dead Django-Era Scaffolding:**
   - `src/lib/api/{config,httpClient,tokenStore,repositories}.js` document a "future Django REST Framework + PostgreSQL backend" with `demoMode: true`. **No Django server exists in the repository**, and only `src/lib/__tests__/api.test.js` imports `httpClient.js`.
3. **Unused Heavy Dependencies in `package.json`:**
   - Grep confirms `three`, `moment`, `lodash`, `jspdf`, `html2canvas`, `react-leaflet`, `react-quill-new`, `recharts`, `canvas-confetti`, `framer-motion`, `@stripe/react-stripe-js`, `@stripe/stripe-js`, `@hello-pangea/dnd`, and `react-hot-toast` have **0 imports** in `src/`, yet `vite.config.js:13` includes all `dependencies` in `PREBUNDLE`.

---

## 3. Database Evaluation & Selection

### Option Comparison

| Criterion | PostgreSQL (Relational ACID) | Base44 Entities (Document/NoSQL) | Firebase Firestore | Ephemeral `mockBase44` |
|---|---|---|---|---|
| Multi-entity ACID Transactions | **Native (`BEGIN/COMMIT`, `SELECT ... FOR UPDATE`)** | Absent (`updateMany` single-doc only) | Limited (500 docs, no relational joins) | None |
| ERP Inventory (Batches, FIFO, Reserved Stock) | **Strong (constraints, generated columns, locks)** | Manual compensation loops | Weak for complex aggregations/FIFO | Lost on restart |
| Multi-tenant / Branch / Warehouse Isolation | **Native PostgreSQL RLS + Foreign Keys** | Platform-locked JSONC rules | Document rules only | None |
| Financial Integrity (Halalas, VAT, Ledger, Invoices) | **Exact `BIGINT` + foreign keys + `UNIQUE` constraints** | No DB-level unique constraints (idempotency race exists) | No relational integrity | None |
| Vendor Lock-in | **Low (standard SQL + Drizzle ORM)** | Complete (Base44) | High (GCP/Firebase) | N/A |

### Decision
**Select PostgreSQL as the primary centralized database**, accessed strictly server-side via **Drizzle ORM** (type-safe schema + SQL migrations + `pg` / Hyperdrive / connection pooling).

**Deployment Target Note:**
- `wrangler.jsonc` currently targets Cloudflare Workers (`workerd`). To talk cleanly to PostgreSQL in Phase 2, either:
  - **(A) Cloudflare Workers + Cloudflare Hyperdrive** (or `postgres` / `@neondatabase/serverless` over TCP/WebSocket), **or**
  - **(B) Node.js server runtime (`@tanstack/react-start` Node preset / Express or Nitro)** with `pg` Pool + PostgreSQL RLS session variables (`SET LOCAL app.user_id`, `SET LOCAL app.branch_id`).
- Both preserve 100% of TanStack Start + React 19 routes and server functions. **No database has been provisioned in Phase 1.**

---

## 4. Target 6-Layer Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│ Layer 1: Presentation & Design System (React 19 + Tailwind + RTL/LTR)  │
│   - Storefront (SSR-enabled public catalog, CSR private cart/checkout) │
│   - Admin ERP Shell (lazy-loaded modules, role-aware navigation)       │
│   - Unified i18n (AR/RTL + EN/LTR) & CSS Token System (src/index.css)  │
├─────────────────────────────────────────────────────────────────────────┤
│ Layer 2: Edge, Gateway & Security Middleware (src/start.js)            │
│   - Security Headers (CSP, HSTS, X-Frame-Options, Referrer-Policy)     │
│   - Auth Session Resolver (httpOnly Cookie + Rotating Refresh Token)   │
│   - RBAC (10 Roles) + ABAC (Branch/Owner/Status) + Rate Limiting       │
├─────────────────────────────────────────────────────────────────────────┤
│ Layer 3: Application Endpoints (createServerFn + REST /api/* Webhooks) │
│   - Zod Strict Input Schemas + Idempotency Keys                        │
│   - Payment Webhooks (Signature-verified, Moyasar / Mada / Apple Pay)  │
├─────────────────────────────────────────────────────────────────────────┤
│ Layer 4: Domain Services & ERP Engines (Pure TS + Server Orchestration)│
│   - Catalog & Pricing Engine (integer halalas, VAT 15%, coupons/promos)│
│   - Inventory Engine (Actual / Reserved / Available, FIFO batches)     │
│   - Order State Machine (11 states, atomic reserve -> capture -> pick) │
│   - Purchasing, Delivery Dispatch, Audit Logger, AI Staff Proposal Bus │
├─────────────────────────────────────────────────────────────────────────┤
│ Layer 5: Data Access & Persistence                                      │
│   - PostgreSQL (31+ normalized tables, FK constraints, RLS, indexes)   │
│   - Object Storage (Supabase Storage `products` & `backups` buckets + MIME/size validation) │
│   - Rate-Limit & Cache Store (PostgreSQL `rate_limits` + SWR cache; optional Redis) │
├─────────────────────────────────────────────────────────────────────────┤
│ Layer 6: Observability, Backups & Supervised AI Staff                  │
│   - Structured JSON logs (no PII/secrets), immutable AuditLog table    │
│   - Daily Supabase Storage JSON snapshots (`/api/cron/backup`) + PITR  │
│   - AI Employees: read-only tools -> AiSuggestion -> Human Approval    │
└─────────────────────────────────────────────────────────────────────────┘
```

### Additional Infrastructure Decisions
- **File & Image Storage:** **Supabase Storage** (`SUPABASE_STORAGE_BUCKET=products` for product/storefront media and `SUPABASE_BACKUP_BUCKET=backups` for private JSON snapshots) via validated server-side multipart endpoint (`/api/admin/upload-image`). Rules: MIME allowlist (`image/jpeg`, `image/png`, `image/webp`), magic-byte inspection, max 5 MB, randomized object key (never local disk or untrusted third-party URLs).
- **Rate Limiting & Caching:** PostgreSQL-backed sliding/fixed window `rate_limits` table shared across Vercel serverless workers (`session.server.ts`) + stale-while-revalidate storefront cache (`storeRepo.js`), with `Cache-Control: public, max-age=60, s-maxage=300` strictly limited to public non-personalized routes.
- **Background Jobs:** Automated Vercel Cron (`/api/cron/backup` protected by `CRON_SECRET`) for daily database backup snapshots uploaded to private Supabase Storage `backups` bucket.

---

## 5. Gradual Mock-Removal & Migration Plan

| Legacy / Mock Module | Current Role | Phase 2 Replacement | Safe Cutover Rule |
|---|---|---|---|
| `src/lib/mockBase44.js` | In-memory arrays for 6 entities | PostgreSQL + Drizzle repositories | Keep until all `server-fns.js` read/write PostgreSQL cleanly, then remove |
| `src/lib/demoAuthContext.jsx` + `login.jsx`/`register.jsx` | `localStorage` passwordless login | Real DB-backed auth (`httpOnly` cookie + Argon2id/scrypt + OTP/MFA) | Unify customer + admin identity under `AuthContext` |
| `src/lib/ordersContext.jsx` + `DEMO_ORDERS` | `localStorage` seeded order list | `listMyOrders` / `getMyOrder` server functions scoped by `customer_id` | Purge `DEMO_ORDERS` once customer auth & DB orders are live |
| `src/lib/checkoutContext.jsx` + `DEMO_ADDRESSES` | Static Riyadh addresses | `customer_addresses` PostgreSQL table + Address CRUD UI | Keep checkout context for active selection ID only |
| `src/routes/_fresh/notifications.jsx` (`NOTIFS`) | Static 3-item array | `notifications` table + event dispatcher | Replace static array when order/promo events write DB notifications |
| `src/lib/api/{config,httpClient,repositories,tokenStore}.js` | Dead Django REST scaffolding | Remove (and migrate/retire `api.test.js`) | Confirm 0 non-test imports before deleting |
| `base44:document` + `@base44/*` | Base44 sandbox hooks & SDK | Independent HTML scripts / self-hosted telemetry & auth | Decouple cleanly once PostgreSQL + custom auth replace Base44 backend |
