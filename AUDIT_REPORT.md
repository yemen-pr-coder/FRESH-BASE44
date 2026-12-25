# تقرير التدقيق الهندسي الشامل — FRESH E-Commerce (`AUDIT_REPORT.md`)

**تاريخ التدقيق:** 2026-12-24  
**نطاق التدقيق:** فحص معماري، أمني، برمجي، واختباري شامل لشفرة مشروع **FRESH** محلياً (React 19، TanStack Start / Router / Query، Tailwind CSS، Drizzle ORM، Supabase PostgreSQL & Storage، Nitro / Vercel preset).  
**الحكم النهائي للإطلاق:** **جاهز للإطلاق التشغيلي بنظام الدفع عند الاستلام (COD) المشروط باستكمال التحقق الخارجي على Supabase الحية وVercel وبعض البنود التجارية القانونية للمتجر** — مع إبقاء الدفع الإلكتروني معطلاً (`PAYMENT_ENABLED=false`) لحين إتمام KYC/KYB.

---

## 1. ملخص البنية التقنية المكتشفة

| الطبقة | التقنية المعتمدة فعلياً في الشفرة | المسار / المرجع |
|---|---|---|
| الواجهة الأمامية والـ SSR | React 19 + TanStack Start + TanStack Router + TanStack Query + Tailwind CSS | `src/routes/`, `src/components/`, `vite.config.js` |
| دوال الخادم وواجهات API | `createServerFn` + مسارات HTTP في `/api/*` | `src/lib/server-fns.js`, `src/routes/api/*` |
| قاعدة البيانات وORM | Drizzle ORM (`postgres-js`) مع 15 جدول PostgreSQL (Supabase) + ذاكرة احتياطية مقيدة للتطوير والاختبار (`localStore.js`) | `src/lib/db/schema.ts`, `src/lib/db/index.ts`, `src/lib/server/pgStore.server.ts` |
| تخزين الوسائط والنسخ الاحتياطي | Supabase Storage (`products` عام، `backups` خاص) | `src/routes/api/admin.upload-image.js`, `src/routes/api/cron.backup.js` |
| المصادقة والصلاحيات | جلسات `HttpOnly` موقعة بـ HMAC-SHA256، تجزئة كلمات المرور عبر `scrypt`، نظام RBAC بـ 13 دوراً و12 صلاحية | `src/lib/session.server.js`, `src/lib/auth-middleware.js`, `src/lib/rbac.js` |
| البنية الإنتاجية والنشر | Nitro (`preset: "vercel"`) + Cron يومي (`03:00 UTC`) | `vite.config.js`, `vercel.json` |

---

## 2. نتائج الفحص والثغرات / الثغرات المنطقية المكتشفة وأسبابها الجذرية

| المعرف | الخطورة | الوصف والموقع | السبب الجذري | المعالجة المنفذة |
|---|---|---|---|---|
| **AUD-01** | عالية | **نقص حالات دورة حياة الطلب وإرجاع المخزون عند المرتجعات** (`adminValidation.js`, `pgStore.server.ts`, `server-fns.js`) | لم تكن هناك حالات `needs_review` أو `ready_for_delivery` أو `failed_delivery` أو `returned`، وكان استرجاع المخزون مقتصراً على `cancelled` فقط. | إضافة الحالات الأربع بتوافق رجعي مع `"placed"`، وجعل `"delivered"` و`"returned"` و`"cancelled"` نهائية، وتوسيع استرجاع المخزون ودفعات FEFO ليشمل `"returned"` مع قفل `stockDeducted=false` لمنع الاسترجاع المزدوج. |
| **AUD-02** | عالية | **عدم وجود توثيق خادمي لتحصيل الدفع عند الاستلام (COD)** (`pgStore.server.ts`, `server-fns.js`, `OrderDetailScreen.jsx`) | كانت طلبات الدفع النقدي تبقى `paymentStatus = "pending"` دون آلية رسمية موثقة لتأكيد التحصيل النقدي أو مطابقة المبلغ. | إضافة `pgAdminRecordCodCollection` و`adminRecordCodCollection` مع قفل `FOR UPDATE`، التحقق من طريقة الدفع النقدي، مطابقة المبلغ تماماً لـ `totalAmount`، Idempotency، وسجل `COD_PAYMENT_COLLECTED` في `audit_logs` + زر مؤكد في صفحة تفاصيل الطلب. |
| **AUD-03** | عالية | **تطابق المبلغ والعملة ومنع خفض حالة الدفع في Webhooks** (`webhooks.tap.js`, `webhooks.moyasar.js`, `pgStore.server.ts`, `localStore.js`) | التحقق كان يفحص التوقيع وIdempotency لكنه لم يتحقق من مطابقة `amount` و`currency === "SAR"` لـ `order.totalAmount` أو يمنع حدثاً متأخراً فاشلاً من خفض طلب مدفوع `paid`/`CAPTURED`. | فرض التحقق من SAR والمبلغ بالهللة مع تسجيل `PAYMENT_WEBHOOK_MISMATCH` في `audit_logs` وإرجاع `{ mismatch: true }` دون تعديل الطلب، مع منع خفض حالة `paid`/`CAPTURED` إلا بحالات الاسترداد (`refunded`/`void`). |
| **AUD-04** | متوسطة | **أخطاء TypeScript في بناء الخط الزمني لحالات الاستثناء** (`pgStore.server.ts:216,224`) | استنتاج TypeScript لنوع `entries` منع إسناد `at: string \| null` في `buildOrderTimeline`. | تعريف النوع الصريح `Array<{ status: string; label: string; done: boolean; at: string \| null }>`، واجتياز `npx tsc --noEmit` بنجاح تام. |
| **AUD-05** | متوسطة | **غياب Rate Limiting على إنشاء الطلب ونموذج تواصل وهمي** (`server-fns.js`, `contact.jsx`) | `placeOrder` لم يطبق حداً للمعدل، وصفحة `/contact` كانت تعرض حالة نجاح محلية دون إرسال للخادم واستخدمت `support@fresh.demo`. | إضافة `consumeAuthRateLimit("order_place", ip, 30, 60_000)` على `placeOrder`، وبناء `submitContactMessage` المحمية بـ Zod + `consumeAuthRateLimit` + `audit_logs`، وتحديث البريد الافتراضي إلى `care@fresh.sa`. |
| **AUD-06** | متوسطة | **تضارب مواعيد التوصيل وثوابت التوصيل والصفحات القانونية** (`_fresh.jsx`, `AppFooter.jsx`, `shipping-policy.jsx`, `terms.jsx`, `privacy.jsx`, `returns.jsx`, `about.jsx`) | كانت ساعات العمل والتوصيل والحد الأدنى والرسوم مكتوبة بشكل ثابت متفرق بدلاً من قراءة `store_settings`. | تحميل `storeSettingsQueryOptions()` في `_fresh.jsx` والصفحات القانونية، وربط `DELIVERY_SLOTS` من `checkoutContext.jsx`، مع توضيح أن بيانات السجل التجاري والرقم الضريبي والعنوان الوطني قيد الاستكمال التجاري دون اختلاق أرقام. |
| **AUD-07** | منخفضة | **مراجع غير متزامنة في قوالب البيئة ووثيقة المعمارية** (`env.production.template`, `.env.production.example`, `docs/architecture/SYSTEM_ARCHITECTURE.md`) | احتواء `env.production.template` على مرجع مشروع Supabase ثابت وعبارة قديمة، وإشارة وثيقة المعمارية إلى R2/S3. | تنقية `env.production.template`، إنشاء `.env.production.example` موثق، وتحديث `docs/architecture/SYSTEM_ARCHITECTURE.md` ليعكس Supabase Storage وPostgreSQL `rate_limits` و`/api/cron/backup`. |

---

## 3. نقاط خارجية خارج نطاق بيئة العمل (`BLOCKED / NOT TESTED`)

لا يحتوي هذا المحيط البرمجي على أداة Vercel CLI أو `.git` أو بيانات اتصال حية لـ Supabase (`DATABASE_URL`، `SUPABASE_URL`، `SUPABASE_SERVICE_ROLE_KEY`). وعليه تبقى البنود التالية بانتظار تنفيذ المالك على البنية السحابية:
1. التحقق الحي من ترحيلات Drizzle (`npm run db:migrate`) و`SELECT rowsecurity FROM pg_tables` على قاعدة بيانات الإنتاج في Supabase.
2. فحص التشغيل الحي على Vercel Preview / Production (`/admin/health` بحالة Supabase الحية، رفع الصور الفعلي إلى Bucket `products`، واختبار `/api/cron/backup`).
3. اختبارات المتصفح الكاملة (Playwright E2E) لرحلة الشراء ولوحة الإدارة مع Supabase الحية.
4. تعبئة البيانات التجارية الرسمية (السجل التجاري، الرقم الضريبي، العنوان الوطني) وتوثيق KYC/KYB لتفعيل الدفع الإلكتروني.
