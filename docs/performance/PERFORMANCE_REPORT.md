# FRESH — Performance Baseline Report (Phase 1)

**Measurement Date:** 2026-12-08  
**Build Tool:** `vite build` (`npm run build`, exit 0 in `2.52s`)

---

## 1. Measured Build Bundle Sizes (`dist/`)

Measured directly on `dist/client` and `dist/server` after `vite build`:

| Artifact Scope | File Count | Raw Size | Gzip Size | Largest Chunk | Budget Status |
|---|---|---|---|---|---|
| `dist/client` JS | 107 files | **1,270,090 bytes** (~1.21 MB) | **403,923 bytes** (~394.5 KB) | `assets/index-Dzg5ChDV.js`: **917,348 B raw / 283,292 B gzip** | **OVER BUDGET** (`283.3 KB > 250 KB` gzip initial chunk) |
| `dist/client` CSS | 1 file | **56,471 bytes** (~55.1 KB) | **10,712 bytes** (~10.5 KB) | Single stylesheet | OK |
| `dist/server` JS | 127 files | **3,282,943 bytes** (~3.13 MB) | **755,765 bytes** (~738.1 KB) | `index.js`: 896,256 B raw / 194,291 B gzip | Baseline recorded |

---

## 2. Core Web Vitals & Runtime Lab Metrics

| Metric | Target Budget | Phase 1 Status | Reason |
|---|---|---|---|
| **LCP** (Mobile 4G) | `<= 2.5 s` | **NOT MEASURED / BLOCKED** | No headless Lighthouse / Chromium telemetry profiler in CLI environment |
| **INP** | `<= 200 ms` | **NOT MEASURED / BLOCKED** | Same |
| **CLS** | `<= 0.1` | **NOT MEASURED / BLOCKED** | Same |
| **TTFB** (Edge SSR) | `<= 800 ms` | **NOT MEASURED (Synthetic local `curl` 200 OK only)** | Local dev server is not edge production |

*(In compliance with strict anti-fabrication rules, no Web Vitals numbers are guessed or fabricated.)*

---

## 3. Architectural Performance Bottlenecks Identified

1. **Storefront SSR Disabled (`src/routes/_fresh.jsx:5`):**
   - `export const Route = createFileRoute("/_fresh")({ ssr: false, ... })` forces all 16 storefront pages (`/`, `/categories`, `/product/$productId`, `/search`) to render empty/client-hydrated on load, degrading LCP and search engine indexing. Public catalog routes should use SSR + edge `Cache-Control`, keeping `ssr: false` only for authenticated/private pages (`/cart`, `/checkout*`, `/orders*`, `/profile`, `/admin*`).
2. **Oversized Main Client Entry (`283.3 KB` gzip):**
   - `assets/index-Dzg5ChDV.js` exceeds the `250 KB` gzip target because no routes use `createLazyFileRoute` / `lazy()`, and root bundles `@base44/sdk`, auth flows, and shared providers eagerly.
3. **Unused Heavy Packages Prebundled (`vite.config.js:12-13`, `package.json`):**
   - `grep` confirms **0 imports** in `src/` for `three`, `moment`, `lodash`, `jspdf`, `html2canvas`, `react-leaflet`, `react-quill-new`, `recharts`, `framer-motion`, `canvas-confetti`, `@stripe/*`, `@hello-pangea/dnd`, and `react-hot-toast`. Yet `vite.config.js` iterates `Object.keys(dependencies)` into `optimizeDeps.include`, slowing dev startup and risking accidental client bloat once imported without `lazy()`.
4. **No Server-Side Pagination or Search (`src/lib/server-fns.js`):**
   - `listStorefrontProducts` and `adminListProducts` and `adminListOrders` hardcode `limit: 500`, shipping the entire catalog/order list over the wire and filtering in browser memory (`search.jsx`).
5. **Incomplete Skeletons (`pendingComponent`) & Error Boundaries:**
   - Only 5 of 34 routes (`_fresh/index`, `_fresh/categories`, `_fresh/category.$categoryId`, `_fresh/favorites`, `admin.inventory`) define `pendingComponent`.
6. **Image Delivery:**
   - `ProductImage.jsx` renders external URLs directly with no responsive `srcset`/`sizes`, blur placeholder, or WebP pipeline.
7. **N+1 / Duplicate Queries in Admin:**
   - `admin.index.jsx` executes `adminDashboardStats()` (8 parallel entity queries) plus `adminListOrders()` (all 500 orders just to `.slice(0, 5)`!).
   - Product admin routes separately refetch `adminListProducts` + `adminListCategories`.
