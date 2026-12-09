# Base44 Migration Audit & Mapping

**Audit Date:** 2026-12-08  
**Scope:** Complete inventory of Base44 migration state across routes, components, entities, server functions, auth, permissions, CRUD, uploads, settings, notifications, mocks, and missing ERP functionality.

---

## 1. Core Infrastructure Audit (`mockBase44`, `base44Client`, `auth-middleware`, `server-fns`)

### 1.1 `src/lib/auth-middleware.js`
- **What works:** Applies `authMiddleware` to every server function and `base44RequestMiddleware` to every HTTP request (`src/start.js`). Defines `requireUser`, `requireUserRoute`, and `requireAdmin` (returning HTTP `401` if unauthenticated, `403` if `user.role !== "admin"`).
- **Problems:**
  - When `Base44-App-Id` header is absent (always true outside Base44 platform), `withGetBase44` routes to `getLocalMockBase44(request)`.
  - `requireAdmin` is binary (`role !== "admin"`). There are no 10-role RBAC checks, no permission matrix, and no branch/warehouse/ownership ABAC middleware.
  - `authMiddleware` reads client token via `@base44/sdk` (`getAccessToken()` from `localStorage`), not `httpOnly` server cookies.

### 1.2 `src/lib/mockBase44.js`
- **What works:** Implements in-memory `filter`, `list`, `get`, `create`, `bulkCreate`, `update`, `updateMany` (including `$gte`, `$gt`, `$lte`, `$lt`, `$in`, `$ne`, `$inc`), `delete`, `count`, and `aggregate` so the app boots and passes runtime checks in standalone mode.
- **Problems:**
  - Data is stored in volatile Node/worker memory seeded from `demoData.js` and resets on server restart.
  - **Enforces ZERO RLS rules** (`asServiceRole` aliases the exact same client object).
  - Ignores `opts.fields` projection (masking real projection bugs such as `listCategories` omitting `"slug"`).
  - `auth.me()` always throws `401 Unauthorized`, making `/admin` unreachable in standalone mode.
  - No true DB transactions, locks, or unique constraints (`idempotencyKey` uniqueness is not enforced atomically).

### 1.3 `src/api/base44Client.js`
- **What works:** Wraps `createClient` when `VITE_BASE44_APP_ID` exists and provides a non-crashing `fallbackAuth` stub otherwise.
- **Problems:**
  - `fallbackAuth.hasToken()` always returns `false`; `loginViaEmailPassword` / `register` / `verifyOtp` throw `"غير متوفرة في الوضع المحلي"`.
  - Still coupled directly to `@base44/sdk` and `localStorage` tokens (`base44_access_token`).

### 1.4 `src/lib/server-fns.js` (26 Server Functions)
- **Public Read Functions (7):** `listStorefrontProducts`, `getProduct`, `listCategories`, `getActivePromotion`, `listActivePromotions`, `getStoreSettings`, `getServerInfo`.
- **Public Write Function (1):** `placeOrder`.
- **Admin Functions (18, all gated with `.middleware([requireAdmin])`):**
  - Dashboard: `adminDashboardStats`
  - Products: `adminListProducts`, `adminCreateProduct`, `adminUpdateProduct`, `adminDeleteProduct`
  - Categories: `adminListCategories`, `adminCreateCategory`, `adminUpdateCategory`, `adminDeleteCategory`
  - Orders: `adminListOrders`, `adminGetOrder`, `adminUpdateOrderStatus`
  - Inventory: `adminListStockMovements`
  - Promotions: `adminListPromotions`, `adminCreatePromotion`, `adminUpdatePromotion`, `adminDeletePromotion`
  - Settings: `adminUpdateStoreSettings`
- **Confirmed Code Defects in `server-fns.js`:**
  1. **Line 64 (`listCategories`):** `fields: ["name", "emoji", "sortOrder", "active"]` omits `"slug"`, while `CategoryTile.jsx` and `categories.jsx` depend on `category.slug`. Works in `mockBase44` only because `mockBase44` ignores `fields`; fails on real Base44!
  2. **Lines 412–417 (`CategoryInput`):** Omits `slug`, so `adminCreateCategory` strips `slug` via Zod while `Category.jsonc` requires `slug` and `Product.categoryId` links to it.
  3. **Lines 441–447 (`adminDeleteCategory`):** No server-side check preventing deletion of a category still referenced by products (check exists in UI only at `admin.categories.jsx`).
  4. **Lines 168–292 (`placeOrder`):**
     - Open to anonymous callers (no `requireUser`, no `customerId` stored on `Order`, no rate limiting).
     - Does not check `settings.isOpen === false` (store closed toggle is UI notice only).
     - Does not reject expired products (`expiryDate < today`).
     - Does not apply promotion discounts, coupons, or VAT (15%), nor verify any payment capture.
     - `validateOrder` imported at line 7 is never called.
  5. **Lines 620–622 (`getStoreSettings`):** Returns full record including `updatedBy` (admin user id) to anonymous visitors.
  6. **Scale / Pagination:** `limit: 500` on products/orders and `limit: 50` on stock movements with no cursor/page pagination or server-side search.

---

## 2. Migration Inventory by Domain

### 2.1 Pages / Routes (34 Routes Total)
- **Migrated Storefront (`src/routes/_fresh/*`, 16 routes):** `/`, `/categories`, `/category/$categoryId`, `/product/$productId`, `/search`, `/favorites`, `/cart`, `/checkout`, `/checkout/review`, `/checkout/payment`, `/order/confirm`, `/orders`, `/orders/$orderId`, `/notifications`, `/profile`, `/settings`. *(Note: `_fresh.jsx` sets `ssr: false` on all 16 storefront routes.)*
- **Migrated Admin (`src/routes/admin*.jsx`, 9 route files + 1 layout):** `/admin`, `/admin/products`, `/admin/products/new`, `/admin/products/$productId`, `/admin/categories`, `/admin/orders`, `/admin/orders/$orderId`, `/admin/inventory`, `/admin/promotions`.
- **Auth & Entry (`src/routes/*.jsx`, 6 routes):** `/welcome`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/api/itime`.
- **Missing Routes (Required for ERP & Saudi Storefront):**
  - Storefront Legal/Compliance: `/about`, `/terms`, `/privacy`, `/shipping`, `/returns`, `/contact`, `/faq`, `/complaints`.
  - Customer Auth/Account: real `/orders/$orderId/invoice`, `/profile/addresses`, `/mfa`, `/oauth/consent` (component exists in `src/components/auth/` without route).
  - Admin ERP Modules: `/admin/customers`, `/admin/employees`, `/admin/roles`, `/admin/branches`, `/admin/warehouses`, `/admin/batches`, `/admin/waste`, `/admin/suppliers`, `/admin/purchase-orders`, `/admin/coupons`, `/admin/drivers`, `/admin/delivery-zones`, `/admin/invoices`, `/admin/refunds`, `/admin/reports`, `/admin/audit-logs`, `/admin/notifications`, `/admin/legal`, `/admin/ai-staff`.

### 2.2 Components
- **Storefront (`src/components/fresh/*`, 29 files):** Migrated UI-2 visual kit (`AppHeader`, `AppLayout`, `BottomNav`, `HomeHero`, `CategoryTile`, `ProductCard`, `ProductGrid`, `ProductImage`, `PromoBanner`, `PromoCarousel`, `CartSummary`, `CheckoutSteps`, `SortBar`, `StatusPill`, `StickyActionBar`, `StoreNotice`, `OrderTimeline`, `SubHeader`, `MobileMenu`, `HeaderSearch`, `QuantityStepper`, `RefreshIndicator`, `SectionHeader`, `ProductGridSkeleton`, `PageError`, `EmptyState`, `AuthShell`, `DemoBadge`).
- **Admin (`src/components/admin/*`, 4 files):** `AdminLayout`, `AdminUi`, `ForbiddenScreen`, `ProductForm`. Missing: `ImageUploader`, `CustomerTable`, `SupplierForm`, `PoForm`, `CouponForm`, `RoleMatrix`, `AuditLogViewer`, `ReportCharts`, `AiProposalQueue`.
- **Settings & Shared (`src/components/settings/*` 5 files, `src/components/shared/*` 4 files):** Complete design-token-compliant controls.
- **UI Primitives (`src/components/ui/*`):** Includes original Radix wrappers + 14 newly restored primitives (`button`, `input`, `label`, `textarea`, `switch`, `image`, `sonner`, `select`, `dialog`, `alert-dialog`, `sheet`, `popover`, `command`, `input-otp`).
- **Auth Boilerplate (`src/components/auth/*`, 14 files):** Present (`LoginPage`, `RegisterPage`, `ForgotPasswordPage`, `ResetPasswordPage`, `Mfa*`, `ConsentPage`, `AuthGate`, `UserNotRegistered`), mostly English, physical CSS (`pl-10`, `mr-2`), and unused by `/login` and `/register`.

### 2.3 Entities (`base44/entities/*.jsonc`)
- **Defined & Working Schemas (6):** `Product.jsonc`, `Category.jsonc`, `Order.jsonc` (admin-only `rls.create`), `Promotion.jsonc`, `StockMovement.jsonc`, `User.jsonc`.
- **Corrupted Entity Schema (1 — CRITICAL DEFECT):** `base44/entities/StoreSettings.jsonc` currently contains an exact duplicate of `StockMovement.jsonc` (`"name": "StockMovement"`).
- **Missing Entities / Tables (25+):** `Branch`, `Warehouse`, `InventoryBatch`, `Supplier`, `PurchaseOrder`, `PurchaseOrderItem`, `Customer`, `CustomerAddress`, `Coupon`, `CouponUsage`, `DeliveryZone`, `Driver`, `DeliveryAssignment`, `Payment`, `Refund`, `Invoice`, `Notification`, `AuditLog`, `Role`, `Permission`, `LegalPage`, `Complaint`, `AiEmployee`, `AiTask`, `AiSuggestion`, `AiRunLog`.

### 2.4 Auth, Permissions, Uploads, Settings & Notifications
- **Authentication:** Split-brain architecture — admin uses `AuthContext` (`base44.auth`), customers use `DemoAuthProvider` (`localStorage`, any password accepted), password reset pages (`forgot-password.jsx`, `reset-password.jsx`) point to Base44 English boilerplate.
- **Permissions:** Binary (`admin` vs `user`). No RBAC roles or ABAC branch/owner scoping.
- **Image/File Uploads:** Completely missing (`0` file inputs, `0` upload endpoints). `ProductForm.jsx` accepts a raw URL text input only.
- **Settings:** `StoreSettings` stores name/logo/contact/hours/open/minOrder/deliveryFee/freeOver, validated client & server. Missing tax/VAT rate, CR number, legal merchant info, and `isOpen` checkout enforcement.
- **Notifications:** Preference toggles saved in `localStorage` + `auth.updateMe({ prefs })`; `/notifications` renders a hardcoded 3-item `NOTIFS` array; zero delivery channels (Email/SMS/Push/In-app DB).

---

## 3. Base44-Coupled vs Mock/Static vs Missing Matrix

| الوظيفة الأصلية | الوضع الحالي | المشكلة | الإجراء المطلوب | اختبار التحقق |
|---|---|---|---|---|
| **قاعدة البيانات والكيانات (`base44/entities/*`)** | تعمل محليًا عبر `mockBase44.js` في الذاكرة فقط | لا توجد قاعدة بيانات دائمة؛ إعادة التشغيل تمحو التعديلات؛ `StoreSettings.jsonc` تالف ومطابق لـ `StockMovement.jsonc` | تأسيس PostgreSQL + Drizzle ORM بالمخطط الكامل (31+ جدول) وإصلاح تعريف `StoreSettings` | اختبارات تكامل DB + فحص الهجرة والقيود (`vitest` integration) |
| **مصادقة العملاء (`/login`, `/register`)** | واجهة محلية via `DemoAuthProvider` (`localStorage`) | تقبل أي بريد/كلمة مرور بلا تحقق أو جلسة خادم | استبدال `DemoAuthProvider` بمصادقة حقيقية (`httpOnly` cookies + Argon2id + التحقق من الهوية/OTP) وتعريب `forgot/reset-password` | اختبارات مصادقة سلبية/إيجابية (401 عند كلمة مرور خاطئة، قفل المحاولات، تسجيل خروج فعلي) |
| **مصادقة الإدارة (`/admin`)** | محمية بـ `AuthContext` + `requireAdmin` عبر Base44 | معطلة خارج منصة Base44 لأن `mockBase44.auth.me()` يرجع `401` و`fallbackAuth` يرجع `false` | ربط `requireAdmin` و`requirePermission` بنظام جلسات PostgreSQL مستقل مع دعم MFA و10 أدوار RBAC | اختبار HTTP مباشر على `/admin` و`_serverFn/admin*` (401 للمجهول، 403 لغير المخوّل، 200 للمشرف) |
| **كتالوج التصنيفات (`listCategories`, `adminCreateCategory`)** | يعرض الفئات محليًا بفضل تجاوز `mockBase44` | `listCategories` لا يطلب `slug` في `fields`؛ `CategoryInput` يحذف `slug` بـ Zod؛ `adminDeleteCategory` لا يفحص المنتجات المرتبطة | إضافة `slug` في `listCategories` و`CategoryInput` وإضافة تحقق خادمي يمنع حذف فئة تحوي منتجات | اختبار وحدة/تكامل: إنشاء فئة بالـ `slug` وظهورها في نموذج المنتج، ومنع حذف فئة مرتبطة (409) |
| **إعدادات المتجر (`StoreSettings`)** | تُقرأ من `mockBase44` / `DEFAULT_STORE_SETTINGS` | ملف `StoreSettings.jsonc` تالف؛ `getStoreSettings` يُسرّب `updatedBy`؛ `isOpen=false` غير مطبّق في `placeOrder`؛ لا توجد حقول الضريبة/السجل التجاري | إنشاء جدول `store_settings` في PostgreSQL، حذف `updatedBy` من القراءة العامة، منع الطلب عند `isOpen=false`، إضافة VAT 15% وCR | اختبار تكامل: طلب أثناء الإغلاق يُرفض بـ 400، وقراءة الإعدادات العامة تخلو من معرف المشرف |
| **محرك الطلبات والدفع (`placeOrder`, `checkout.payment.jsx`)** | يسعّر الأصناف ورسوم التوصيل والحد الأدنى خادميًا (`7D`) | لا يفرض تسجيل الدخول أو ربط `customer_id`، لا خصومات/كوبونات، لا ضريبة VAT، لا دفع إلكتروني فعلي، ثغرة سباق `idempotencyKey` | ربط `placeOrder` بـ `customer_id` + `branch_id` + `UNIQUE(idempotency_key)` + حجز مخزون `FOR UPDATE` + VAT + بوابة دفع (COD الآن + Moyasar/Mada لاحقًا) | اختبار تزامن (10 طلبات متوازية على آخر وحدة -> نجاح 1 فقط) + اختبار `idempotency` |
| **سجل طلبات العميل (`/orders`, `/orders/$orderId`, `/order/confirm`)** | يقرأ من `localStorage` (`OrdersProvider` + `DEMO_ORDERS`) | بيانات تجريبية محلية لا تتحدث من الإدارة ولا تعمل عبر الأجهزة | إنشاء server functions `listMyOrders` و`getMyOrder` مقيدة بـ `customer_id` وحذف `DEMO_ORDERS` | اختبار عزل الملكية (ABAC): العميل A لا يستطيع قراءة طلب العميل B (403) |
| **عناوين التوصيل (`/checkout`, `/profile`)** | قائمة ثابتة `DEMO_ADDRESSES` وزر الإضافة Toast | لا يوجد جدول عناوين أو CRUD فعلي | إنشاء جدول `customer_addresses` مع حدود المناطق ومسارات إضافة/تعديل/حذف مقيدة بالمالك | اختبار تكامل: إضافة عنوان وحذفه، ومنع تعديل عنوان عميل آخر |
| **إدارة المخزون والدفعات (`/admin/inventory`)** | عرض الرصيد وسجل `StockMovement` للقراءة فقط | لا يوجد تعديل يدوي (`admin_adjust` بلا واجهة/دالة)، لا دفعات/FIFO، لا فروع/مستودعات، لا مخزون محجوز/متاح، لا منع للمنتجات المنتهية | بناء نظام الدفعات (`inventory_batches`)، `actual/reserved/available`، التعديل اليدوي والهدر والجرد، ومنع بيع المنتهي تلقائيًا | اختبار خصم FIFO من أقدم دفعة + اختبار منع بيع منتج منتهي الصلاحية |
| **رفع صور المنتجات (`ProductForm.jsx`)** | حقل نصي `رابط الصورة` فقط | لا يوجد `input type="file"` ولا تخزين ملفات ولا تحقق MIME/الحجم | بناء خط رفع متكامل إلى S3/R2 (معاينة، فحص MIME/Magic bytes <= 5MB، تحويل WebP، معرض متعدد الصور) | اختبار وحدة للتحقق من رفض الملفات غير الصورية والأكبر من 5MB + اختبار بقاء الصورة بعد التحديث |
| **العروض والكوبونات (`/admin/promotions`)** | بانر تسويقي نصي (`discountPercent` غير مطبّق على السعر) | لا يوجد محرك تسعير خصومات أو جدول كوبونات وحدود استخدام | إضافة `coupons` و`coupon_usages` ومحرك تسعير خادمي يطبّق الخصم ويمنع التكديس غير المصرح به | اختبار تسعير: كوبون منتهي/مستخدم مسبقًا/دون الحد الأدنى يُرفض بـ 400 |
| **المشتريات والموردون والسائقون والتقارير** | غير موجودة كليًا | غياب كامل في الكيانات والمسارات والواجهة | بناء وحدات ERP في لوحة الإدارة مع جداول `suppliers`, `purchase_orders`, `drivers`, `delivery_zones`, `reports` | اختبارات تكامل لإغلاق أمر شراء (+توريد دفعة للمخزون) وتقارير مطابقة للطلبات المدفوعة |
| **الإشعارات (`/notifications`)** | مصفوفة ثابتة `NOTIFS` (3 عناصر) | لا تُنشأ من أحداث حقيقية ولا تُرسل بريدًا/SMS | بناء جدول `notifications` وقناة أحداث عند تغيّر حالة الطلب وانخفاض المخزون | اختبار إنشاء إشعار تلقائي عند تأكيد/توصيل طلب |
| **الصفحات القانونية والامتثال السعودي (PDPL / نظام التجارة الإلكترونية)** | غير موجودة كليًا | غياب الشروط والخصوصية والاسترجاع والسجل التجاري والرقم الضريبي | بناء `legal_pages` + محرر إداري بالإصدارات + ربط الإقرار عند إتمام الطلب وعرض CR/VAT بالتذييل والفاتورة | اختبار منع إتمام الطلب قبل الموافقة على أحدث إصدار من الشروط |
| **موظفو الذكاء الاصطناعي (`/admin/ai-staff`)** | غير موجود (`ai.server.js` غير مستخدم ومرتبط ببوابة Base44) | لا جداول أو طابور مهام أو موافقات أو سجل تدقيق | بناء بنية اقتراح-ثم-موافقة بشرية (`ai_employees`, `ai_tasks`, `ai_suggestions`, `ai_run_logs`) دون صلاحية تعديل مباشر | اختبار حظر تنفيذ أي اقتراح AI قبل اعتماد بشري مخوّل + تسجيل كل استدعاء |
