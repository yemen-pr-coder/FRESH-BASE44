# تقرير تكامل Supabase وإكمال الخلفية الإنتاجية — منصة FRESH

**المرجع:** مشروع Supabase `itmaktnwjgrqekokcjjt` (`https://itmaktnwjgrqekokcjjt.supabase.co`)
**التقنيات:** TanStack Start + React 19 + Nitro (`preset: "vercel"`) + Drizzle ORM + PostgreSQL (Supabase) + Cloudflare R2 + Vitest
**حالة الدفع:** `PAYMENT_ENABLED=false` (بانتظار استكمال المتطلبات التجارية ومفاتيح الإنتاج)

---

## 1. ملخص البنية الحالية
- **إطار العمل والتصيير:** تطبيق TanStack Start يعمل على Nitro بإعداد النشر `vercel` (Build Output API v3 في `.vercel/output`)، خالٍ تماماً من أي تبعية أو ربط بـ Base44.
- **طبقة البيانات:** تستخدم Drizzle ORM (`drizzle-orm/postgres-js`) فوق PostgreSQL كمصدر وحيد للحقيقة في `src/lib/db/schema.ts` وملفات الترحيل التراكمية في `drizzle/`.
- **تبديل المعاينة الآمن:** في `src/lib/storeRepo.js` و`src/lib/server-fns.js`، عند توفر `DATABASE_URL` تعمل جميع القراءات والكتابات مباشرة عبر `src/lib/server/pgStore.server.ts` و`src/lib/services/orderService.ts` ضد PostgreSQL. عند غياب `DATABASE_URL` في بيئة المعاينة/الاختبار المعزولة فقط، يسقط النظام إلى `localStore.js` دون أي تعطيل للواجهة.
- **الواجهة الأمامية:** لم يتم تعديل الهوية البصرية أو تجربة المستخدم؛ تم فقط مواءمة نماذج الأدوار في `src/routes/admin.users.jsx` لعرض الصلاحيات والأدوار التشغيلية الجديدة.

---

## 2. حالة الاتصال بـ Supabase
- تم فحص وتحديث `src/lib/db/index.ts` و`drizzle.config.ts` و`.env.example`:
  - **دعم Transaction Pooler (المنفذ `6543`):** الدالة `resolveDbConnectionOptions` تكتشف تلقائياً منفذ `6543` أو مضيف `pooler.` أو `pgbouncer=true` وتضبط `prepare: false`, `max: 3`, `idle_timeout: 10`, `connect_timeout: 10`, `max_lifetime: 300`, و`ssl: "require"` لمضيفات `.supabase.co` / `.supabase.com`.
  - **دعم Session Pooler / Direct (المنفذ `5432`) للترحيل والـ Seed:** يضبط `max: 10`, `idle_timeout: 20`, `max_lifetime: 900` مع `ssl: "require"`.
  - **منع تسرب بيانات الاتصال:** تمت إضافة `sanitizeDbErrorMessage(err)` لتنقية أي رسائل خطأ من سلاسل `postgresql://user:password@...` أو معاملات `password/secret/token` قبل الطباعة أو الإرجاع في `/admin/health` أو `check:db`.
  - **آلية إعادة المحاولة (`withDbRetry`):** تعالج أخطاء الشبكة وانقطاع الاتصال العابرة (`ECONNRESET`, `ETIMEDOUT`, `57P01`, `53300`, وغيرها) بمحاولات متدرجة.
- **حالة التشغيل الحي حالياً:** ملف `.env` غير موجود في حاوية البناء الحالية، ومتغير `DATABASE_URL` غير معيّن؛ لذلك لم تُنفَّذ أوامر الترحيل أو الاتصال الحي بقاعدة `itmaktnwjgrqekokcjjt` من هذه البيئة، وهي خطوة جاهزة للتنفيذ فور تزويد `.env` بكلمة المرور الجديدة.

---

## 3. حالة Schema وMigrations (13 جدولاً + RLS صارم)
- **المخطط الوحيد:** `src/lib/db/schema.ts` (دون أي schema موازٍ أو جداول مكررة).
- **ملفات Drizzle Migrations التراكمية:**
  1. `drizzle/0000_init_fresh_schema.sql`: إنشاء الجداول الأساسية العشرة (`users`, `categories`, `products`, `inventory_batches`, `orders`, `order_items`, `order_status_history`, `store_settings`, `audit_logs`, `rate_limit_entries`) مع قيود `CHECK` والفهارس.
  2. `drizzle/0001_enable_strict_rls.sql`: تفعيل Row-Level Security الصارم (`ENABLE ROW LEVEL SECURITY`) وسحب صلاحيات `anon` و`authenticated` على الجداول العشرة الأولى.
  3. `drizzle/0002_production_backend_completion.sql`:
     - توسيع `store_settings`, `categories`, `products`, `orders`, `order_items` بكافة الحقول التشغيلية (الاسم الإنجليزي، سعر التخفيض، الصور والصور المتعددة ومتغيرات الوزن، الخطوة والوحدة والوسوم وتاريخ الصلاحية، كود الطلب، بيانات العميل والعنوان، طريقة وحالة الدفع، تفاصيل الاستبدال والوزن النهائي، علامة `stock_deducted`).
     - إضافة 3 جداول داعمة:
       - `promotions` (العروض الترويجية)
       - `stock_movements` (حركات المخزون الدقيقة مع `idempotency_key`)
       - `payment_webhook_events` (تتبع أحداث بوابات الدفع مع فهرس فريد `(provider, event_id)` لمنع التكرار)
     - تفعيل `ENABLE ROW LEVEL SECURITY` وسحب صلاحيات `anon` و`authenticated` على الجداول الثلاثة الجديدة أيضاً، ليصبح المجموع **13/13 جدولاً محمياً بـ RLS**.
- تم تحديث `src/lib/db/check.ts` للتحقق من وجود جميع الجداول الـ 13 وحالة `rowsecurity = true` لكل جدول، وتحديث `src/lib/db/seed.ts` لتهيئة `store_settings` والفئات والمنتجات ودفعات المخزون وحركة `initial_seed`.

---

## 4. نتائج الفحوصات الفعلية

| الفحص | الأمر المنفذ | النتيجة الفعلية |
|---|---|---|
| فحص الأنواع (TypeScript) | `npx tsc --noEmit` | **ناجح (0 أخطاء)** |
| التدقيق اللغوي والبرمجي (ESLint) | `npm run lint` | **ناجح (`eslint . --quiet`)** |
| الاختبارات الآلية (Vitest) | `npm test` | **ناجح: 14 ملف اختبار / 155 اختباراً ناجحاً** (مع تخطي اختبار الاتصال الحي المشروط بوجود `DATABASE_URL`) |
| فحص صحة قاعدة البيانات | `npm run check:db` | **خرج متوقع `{"ok": false, "error": "DATABASE_URL_UNSET"}`** (منقّى وخالٍ من الأسرار لأن `.env` غير مضبوط في الحاوية) |
| البناء الإنتاجي (Vite + Nitro Vercel) | `npm run build` | **ناجح** (توليد `.vercel/output` بدون أخطاء) |
| التحقق داخل بيئة المنصة | `compile_applet` + `lint_applet` | **ناجح** |
| فحص تسرب الأسرار في الواجهة | `grep` على `src/` | **0 أسرار** في ملفات المتصفح أو متغيرات `VITE_*` |

---

## 5. ما تم ربطه فعلياً بقاعدة البيانات (`DATABASE_URL` Active Path)
- **`src/lib/server/pgStore.server.ts`:**
  - `pgGetStoreSettings` / `pgUpdateStoreSettings` (مع تسجيل `audit_logs` وحذف الشعار القديم من R2 عند التغيير)
  - `pgListCategories` / `pgAdminCreateCategory` / `pgAdminUpdateCategory` / `pgAdminDeleteCategory`
  - `pgListProducts` / `pgGetProduct` / `pgAdminCreateProduct` / `pgAdminUpdateProduct` / `pgAdminDeleteProduct` (مع دعم تمرير `slug` أو `UUID` للفئة من `ProductForm.jsx` وتنظيف صور R2 اليتيمة عند الاستبدال أو الحذف)
  - `pgListPromotions` / `pgAdminCreatePromotion` / `pgAdminUpdatePromotion` / `pgAdminDeletePromotion`
  - `pgListOrders` / `pgGetOrder` / `pgAdminUpdateOrderStatus` / `pgAdminUpdateOrderSubstitution`
  - `pgGetAdminDashboardStats` (حساب المبيعات ومؤشرات الطلبات والتنبيهات من PostgreSQL)
  - `pgListAdminUsers` / `pgAdminUpdateUserRole` (تحقق من صلاحية المستخدم، منع العبث بالحسابات المحمية بدون صلاحية عليا، وتسجيل `audit_logs`)
  - `pgApplyPaymentWebhook` (مع معالجة idempotent عبر `payment_webhook_events`)
- **`src/lib/storeRepo.js` و`src/lib/server-fns.js`:** توجيه كافة دوال المتجر والإدارة إلى `pgStore.server.ts` و`orderService.ts` عند وجود `DATABASE_URL`.
- **`src/lib/session.server.js` و`src/routes/api/auth/*` و`src/routes/api/admin/setup.js`:** قراءة وكتابة المستخدمين في جدول `users` والتحقق من تعميد أول مدير (`claimFirstAdmin`) ومنع إعادة التهيئة بعد وجود مدير.

---

## 6. ما تم تفعيله في المخزون والطلبات
- **معادلة المخزون الصارمة:** `stockAvailable = stockActual - stockReserved` مع قيد `CHECK (stock_actual >= 0 AND stock_reserved >= 0 AND stock_reserved <= stock_actual)`.
- **الحجز والخصم الذري (`src/lib/services/orderService.ts`):**
  - قفل الصفوف أثناء المعاملة عبر `FOR UPDATE` لمنع السباق عند الطلبات المتزامنة (Concurrent Checkout).
  - منع تكرار الطلبات لنفس العملية عبر `idempotency_key` فريد على مستوى `orders`.
  - التحقق من الحد الأدنى للطلب (`minOrderHalalas`) ورسوم التوصيل المجاني (`freeDeliveryOverHalalas`) من جدول `store_settings` على الخادم (عدم الوثوق بأسعار الواجهة).
  - الخصم وفق أقدم تاريخ صلاحية **FEFO** (`ORDER BY expiry_date ASC, received_at ASC`) في `inventory_batches`.
  - تسجيل كل تغيير كمي في `stock_movements` (`order_deduct` عند الطلب، `order_restore` عند الإلغاء، `manual_adjust` أو `initial_seed` للتعديلات اليدوية).
  - تسجيل المسار الزمني في `order_status_history` واسترجاع الكميات المحجوزة/المخصومة تلقائياً إلى المنتج والدفعات عند الانتقال إلى `cancelled`.

---

## 7. حالة المصادقة والصلاحيات (RBAC)
- **الحفاظ على نظام الجلسات المخصص:** Custom Session (توقيع `HMAC-SHA256` عبر `SESSION_SECRET` + تجزئة كلمات المرور عبر `crypto.scryptSync` + كوكيز `HttpOnly` / `SameSite=Lax`).
- **الأدوار الـ 9 التشغيلية (بالإضافة إلى 4 أدوار legacy متوافقة للخلفية + دور `customer`):**
  - أدوار الإدارة العليا: `system_admin`, `owner` (متوافقة أيضاً مع `admin`)
  - أدوار التشغيل: `sales`, `warehouse`, `purchasing`, `accountant`, `delivery_supervisor`, `driver` (متوافقة أيضاً مع `manager`, `staff`, `viewer`)
  - العميل: `customer`
- **الصلاحيات الـ 12 الدقيقة في `src/lib/rbac.js`:**
  - `products.view`, `products.create`, `products.edit`, `products.delete`
  - `orders.view`, `orders.edit`
  - `inventory.manage`, `purchasing.manage`, `finance.view`, `delivery.manage`
  - `settings.edit`, `users.manage`, `audit.view` (مفحوصة خادمياً عبر `requireRole` / `requirePermission` في كل API وServer Function).
- **الحماية الإضافية:** CSRF double-submit/token validation على `/api/admin/setup`، Rate Limiting (`5 محاولات/دقيقة لكل IP`)، وتسجيل محاولات التهيئة والعمليات الإدارية الحساسة في `audit_logs`.

---

## 8. تقييم RLS والعلاقة مع Custom Auth
- يعتمد التطبيق على Custom Session cookie وليس على Supabase Auth JWT، ما يعني أن جلسة المستخدم لا تحقن `auth.uid()` داخل PostgreSQL.
- **الحل المعماري المعتمد والآمن:**
  1. تم تفعيل `ENABLE ROW LEVEL SECURITY` على جميع الجداول الـ 13 وسحب كافة الصلاحيات من أدوار Data API العامة (`anon`, `authenticated`). بالتالي أي وصول مباشر عبر `SUPABASE_PUBLISHABLE_KEY` أو REST/GraphQL من خارج الخادم مرفوض كلياً (`fail-closed`).
  2. يتصل خادم التطبيق (TanStack Start Server Functions / API Routes) عبر Drizzle PostgreSQL بعد اجتياز طبقة `authMiddleware` + `requireUser` + `requirePermission`، ما يمنح عزلاً كاملاً دون فتح أي ثغرة عبر الواجهة العامة.

---

## 9. حالة المدفوعات والويب هوك
- يبقى **`PAYMENT_ENABLED=false`** كما هو مطلوب إلى حين تفعيل المفاتيح الرسمية وربط KYB.
- مسارات الويب هوك `/api/webhooks/moyasar` و`/api/webhooks/tap`:
  - تتحقق من التوقيع السري (`MOYASAR_WEBHOOK_SECRET` / `TAP_WEBHOOK_SECRET`).
  - تستدعي `pgApplyPaymentWebhook` عند توفر `DATABASE_URL` لحفظ الحدث في `payment_webhook_events` بمفتاح فريد `(provider, event_id)` (إرجاع `duplicate: true` بأمان دون تكرار تحديث الطلب)، وتحديث `payment_status`, `payment_provider`, `payment_ref` وتسجيل `audit_logs`.

---

## 10. حالة الصور وتكامل Cloudflare R2
- الرفع في `src/lib/objectStorage.server.js` و`src/lib/mediaStore.server.js` يتحقق من صيغ الصور وMagic Bytes (`WebP` / `AVIF` / `JPEG` / `PNG`) ويوقّع الطلبات بـ AWS SigV4 نحو Cloudflare R2.
- تمت إضافة `extractR2KeyFromUrl` و`deleteObjectR2` و`deleteMediaByUrls` محصورةً بمسارات الوسائط المسموحة (`^(products|promotions|store)/`) لتنظيف الصور اليتيمة تلقائياً (best-effort) عند تحديث صورة المنتج أو شعار المتجر أو حذف المنتج.

---

## 11. الأخطاء والمشاكل المكتشفة أثناء العمل وكيف تم التعامل معها
1. **عدم تطابق معرف الفئة بين `ProductForm.jsx` وقاعدة البيانات:** الواجهة ترسل `category.slug` (مثل `fruits`) بينما العمود `products.category_id` في PostgreSQL هو `UUID`.
   - **الحل:** إضافة `resolveCategoryUuid` في `pgStore.server.ts` لقبول `UUID` أو `slug` وتحويله بسلاسة دون كسر الواجهة، مع إرجاع `categoryId` كـ `slug` للواجهة للحفاظ على التوافق التام.
2. **أخطاء TypeScript (`TS7016` و`TS7006`) عند استيراد وحدات `.js` داخل `pgStore.server.ts`:**
   - **الحل:** تفعيل `"allowJs": true, "checkJs": false` في `tsconfig.json` وإضافة التوصيفات الصريحة للمعاملات في `buildOrderTimeline` حتى نجح `npx tsc --noEmit` بصفر أخطاء.
3. **احتمال تسرب رابط `DATABASE_URL` في رسائل خطأ الاتصال:**
   - **الحل:** فرض `sanitizeDbErrorMessage` في `src/lib/db/index.ts`, `check.ts`, `pgStore.server.ts`, وفحوصات `/admin/health`.

---

## 12. الخطوات المطلوبة من المستخدم لإكمال الإطلاق على الإنتاج
1. **في لوحة تحكم Supabase (`itmaktnwjgrqekokcjjt`):**
   - تغيير كلمة مرور قاعدة البيانات (إذا لم تُغيَّر بعد) وتوليد كلمة مرور عشوائية قوية.
   - نسخ رابط **Session Pooler (منفذ `5432`)** للترحيل والـ Seed، ورابط **Transaction Pooler (منفذ `6543`)** لبيئة الإنتاج على Vercel.
2. **محلياً في ملف `.env` (منسوخ من `.env.example` — لا يُرفع لـ Git):**
   - ضبط `DATABASE_URL` (منفذ `5432` مؤقتاً أثناء الترحيل)، `SUPABASE_URL=https://itmaktnwjgrqekokcjjt.supabase.co`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SESSION_SECRET` (قيمة عشوائية 32+ بايت)، `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`، ومفاتيح Cloudflare R2.
3. **تطبيق قاعدة البيانات والتحقق الحي:**
   ```bash
   npm run db:migrate
   npm run seed
   npm run check:db
   ```
   التأكد من أن `check:db` يعيد `ok: true` ويؤكد وجود 13 جدولاً مع `rlsEnabled: true` لجميعها.
4. **على Vercel (Project Environment Variables):**
   - إضافة `DATABASE_URL` برابط **Transaction Pooler (منفذ `6543` مع `?sslmode=require`)** وباقي متغيرات الخادم السرية (بدون بادئة `VITE_`)، ثم تنفيذ Redeploy والتحقق من صفحة `/admin/health` واختبار تسجيل الدخول وإنشاء طلب تجريبي.

---

## 13. التحقق النهائي من الجاهزية
- **جاهزية الشيفرة والتكامل البرمجي:** جاهز بالكامل ومُختبَر محلياً (`tsc`، `lint`، `155` اختبار Vitest، `vite/nitro build`، `compile_applet`، `lint_applet`).
- **حالة التشغيل الحي مع Supabase (`itmaktnwjgrqekokcjjt`):** **معلّقة على خطوة إعداد الأسرار من قِبل المستخدم** — لم يتم تشغيل `db:migrate` أو `seed` أو اختبارات CRUD الحية ضد قاعدة البيانات الفعلية لأن `DATABASE_URL` وكلمة المرور الجديدة غير متوفرة في بيئة الحاوية الحالية.
