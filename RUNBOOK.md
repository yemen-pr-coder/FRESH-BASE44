# دليل التشغيل والطوارئ (Operational Runbook — FRESH)

هذا الدليل مخصص لفريق التشغيل والهندسة لإدارة متجر **FRESH** في بيئة الإنتاج (Vercel + Nitro + Supabase PostgreSQL + Supabase Storage).

---

## 0. التعامل مع فشل النشر والتراجع السريع (Deployment Failure & Rollback)

### أ) تشخيص فشل البناء أو التشغيل على Vercel
1. افتح **Vercel Dashboard → Deployments → Failed Deployment → Logs** وراجع نوع الخطأ:
   - **خطأ متغير بيئة مفقود (مثل `SESSION_SECRET is required in production`):** تأكد من ضبط `SESSION_SECRET` (32 حرفاً فأكثر) و`DATABASE_URL` (منفذ **Transaction Pooler `6543`**) و`SUPABASE_URL` و`SUPABASE_SERVICE_ROLE_KEY` و`SUPABASE_STORAGE_BUCKET=products` ثم أعد النشر (**Redeploy**).
   - **خطأ ترحيل قاعدة البيانات:** لا تُعدّل الإنتاج عبر `db:push`؛ نفّذ `npm run db:migrate` أولاً ثم تحقّق من `npm run check:db`.
   - **خطأ TypeScript أو حزم ناقصة:** جرّب `npm test && npm run lint && npm run build` محلياً قبل الدفع إلى `main`.
2. **فحص ما بعد النشر مباشرة (Post-Deploy Smoke Check):**
   - افتح **`/admin/health`** وتحقق من: `Database: healthy`، `Supabase Storage: ok`، `Payment: standby` (حتى اكتمال KYC).
   - تأكد من أن الصفحة الرئيسية `/` تعرض المنتجات والتصنيفات ولا توجد أخطاء 5xx في **Vercel → Logs**.

### ب) التراجع الفوري إلى آخر نسخة سليمة (Instant Rollback)
1. من **Vercel Dashboard → Deployments** اختر آخر نشر بحالة **Ready**.
2. اضغط القائمة (**`⋮`**) ← **`Promote to Production`** (يتم التحويل خلال ثوانٍ دون إعادة بناء).
3. إذا كان التحديث يتضمن ترحيلاً في قاعدة البيانات (Migration)، تحقّق من توافق النسخة السابقة مع الأعمدة الجديدة قبل التراجع؛ الترحيلات الإضافية (إضافة عمود/جدول قابل للـ null) آمنة للتراجع، أما الترحيلات الحاذفة فتتطلب استعادة نسخة قاعدة البيانات أولاً (انظر القسم 1).

---

## 1. استعادة قاعدة البيانات والنسخ الاحتياطي (Database Recovery & Backups)

### أ) قواعد الترحيل بين التطوير والإنتاج
- **بيئة التطوير المحلية فقط:** استخدم `npm run db:push` لمزامنة `src/lib/db/schema.ts` سريعاً.
- **بيئة الإنتاج:** يُمنع استخدام `db:push` مباشرة؛ استخدم دائماً مسار الترحيل المعتمد في مجلد `drizzle/`:
  ```bash
  # 1. توليد ملف ترحيل SQL جديد عند تعديل schema.ts
  npm run db:generate

  # 2. تطبيق الترحيلات على قاعدة بيانات الإنتاج
  npm run db:migrate
  ```

### ب) أخذ نسخة احتياطية يدوية قبل أي تغيير كبير
```bash
pg_dump "$DATABASE_URL" --format=custom --no-owner --no-acl -f "fresh_backup_$(date +%Y%m%d_%H%M).dump"
```

### ج) استعادة قاعدة البيانات من نسخة احتياطية
1. أوقف حركة التعديلات الحساسة مؤقتاً (أو فعّل وضع الإغلاق من `/settings` ← `isOpen = false`).
2. استعد النسخة إلى قاعدة بيانات جديدة أو نظيفة:
   ```bash
   pg_restore --dbname="$DATABASE_URL" --clean --if-exists --no-owner --no-acl fresh_backup_YYYYMMDD_HHMM.dump
   ```
3. تحقّق من تكامل الجداول وتطبيق آخر ترحيل:
   ```bash
   npm run db:migrate
   ```
4. إذا كانت القاعدة مستضافة على **Supabase**، يمكنك استخدام **Point-in-Time Recovery (PITR)** أو **Daily Backups** من لوحة Supabase:
   - افتح **Database → Backups** ← اختر نقطة الاستعادة المناسبة قبل الحادثة ← نفّذ Restore ثم تحقّق من **`/admin/health`**.

### د) النسخ الاحتياطي اليومي التلقائي عبر Vercel Cron
- يعمل المسار **`GET /api/cron/backup`** يومياً الساعة **`03:00 UTC`** وفق إعداد `vercel.json`.
- متطلبات التفعيل في **Vercel Environment Variables**:
  - `CRON_SECRET` (قيمة عشوائية سرية بطول 16+ حرفاً — يتحقق منها المسار عبر `timingSafeEqual`).
  - `SUPABASE_BACKUP_BUCKET=backups` (حاوية **خاصة `public: false`** تُنشأ تلقائياً إن لم تكن موجودة).
- يحفظ المسار لقطة JSON للبيانات التشغيلية (مع استبعاد `users.password_hash` و`password_reset_tokens` و`rate_limits`)، وينظّف الرموز والسجلات المنتهية، ويسجّل الحدث `cron_backup_completed` في جدول `audit_logs`.
- **تنبيه:** النسخة JSON الاحتياطية مخصصة للبيانات التشغيلية والاسترجاع السريع للكتالوج والطلبات؛ لاستعادة الحسابات وكلمات المرور بالكامل اعتمد على **Supabase Backups / PITR** أو **`pg_dump`**.
- **الاستعادة من لقطة JSON:** نزّل الملف من **Supabase → Storage → `backups/daily/`** ثم استورد الجداول المطلوبة عبر سكريبت Drizzle أو SQL داخل معاملة (`BEGIN ... COMMIT`) مع مراعاة ترتيب المفاتيح الأجنبية (`roles` ← `store_settings` ← `categories` ← `products` ← `inventory_batches` ← `orders` ← `order_items`).

---

## 2. تخزين الصور (Supabase Storage)

### أ) إنشاء وإعداد Bucket من Supabase Dashboard
1. افتح **Supabase Dashboard → Storage → New bucket**.
2. أنشئ Bucket باسم **`products`**.
3. فعّل **Public bucket** (أو استخدم Signed URLs للوصول المقيد).
4. أضف المتغيرات في **Vercel (`Settings → Environment Variables`)**:
   - `SUPABASE_URL=https://itmaktnwjgrqekokcjjt.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY=<service_role>` (خادمي وسري للغاية — يُمنع وضعه في `VITE_*`)
   - `SUPABASE_STORAGE_BUCKET=products`

### ب) مسار الرفع والعرض
- تُرفع صور المنتجات من لوحة الإدارة (**`/admin/products`**) عبر السحب والإفلات (Drag & Drop) إلى `POST /api/admin/upload-image`.
- يتحقق الخادم من الصلاحية (`products.create` / `products.edit`)، وCSRF، وMagic Bytes (WebP / AVIF / PNG / JPEG)، والحد الأقصى (2 ميجابايت)، ثم يحفظها باسم `UUID + ext` آمن في Supabase Storage ويرجع `{ path, publicUrl }`.
- تُعرض الصور في المتجر عبر `publicUrl` أو عبر `/api/media/$file` (الذي يرجع `HTTP 503` إذا لم تكن متغيرات التخزين مضبوطة).

---

## 3. إدارة الأدوار والصلاحيات (RBAC Management)

### أ) الأدوار والصلاحيات
- **الأدوار العليا:** `system_admin`, `owner`, `admin` (جميع الصلاحيات الـ 12).
- **أدوار التشغيل والمستودع:** `manager`, `warehouse`, `purchasing`, `sales`, `accountant`, `delivery_supervisor`, `driver`, `staff`, `viewer`.
- **العملاء:** `customer` — محظور من `/admin/*`.

### ب) التعديل الاعتيادي للأدوار وإدارة الموظفين
- من لوحة الإدارة: افتح **`/admin/users`** (متاح فقط لمن يملك صلاحية `users.manage`).
- يمكنك من نفس الصفحة:
  - إنشاء حساب موظف جديد وتحديد دوره مباشرةً (الدور الافتراضي `viewer` لتقليل الصلاحيات).
  - تغيير دور أي مستخدم أو **تعطيل/تفعيل الحساب** (`is_active = false/true`)، مع إبطال فوري لذاكرة الجلسات (`invalidateUserSessionCache`) ليُطرد الحساب المعطّل من `/api/auth/me` دون انتظار انتهاء الـ 60 ثانية.
- لا يُسمح للنظام بتخفيض صلاحية الحساب النشط الذي يُجري الطلب أو تعطيل نفسه لمنع عزل جميع المدراء.

### ج) الاستعادة الطارئة لدور `admin` إذا فُقد الوصول
1. تأكّد من وجود الدور في جدول `roles` وترقية المستخدم عبر `psql` أو SQL Editor:
   ```sql
   INSERT INTO roles (name, description)
   VALUES ('admin', 'مدير النظام الكامل')
   ON CONFLICT (name) DO NOTHING;

   UPDATE users
   SET role = 'admin', is_active = true, updated_at = now()
   WHERE email = 'admin@fresh.sa';
   ```
2. أو إعادة تدوير كلمة المرور/إنشاء حساب مدير عبر متغيرات البيئة (`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`) ثم تشغيل `npm run seed`.

---

## 4. مراقبة الأخطاء والصحة التشغيلية (Monitoring, Logs & Troubleshooting)

### أ) لوحة الفحص الفوري `/admin/health`
افتح **`/admin/health`** للتحقق الحي من ثلاث طبقات أساسية:
1. **قاعدة البيانات (`PostgreSQL`):** ينفّذ استعلام `SELECT 1` ويعرض زمن الاستجابة (`latencyMs`) أو تنبيهاً إذا كان النظام يعمل على الذاكرة الاحتياطية.
2. **تخزين الصور (`Supabase Storage`):** يتحقق من وجود متغيرات `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` ويرسل طلب `HEAD` إلى حاوية Storage ويعرض الحالة: `ok` / `error` / `not_configured`.
3. **بوابات الدفع (`Moyasar / Tap`):** يعرض حالة `PAYMENT_ENABLED` ووجود المفاتيح السرية ومفاتيح الـ Webhook دون كشف قيمها.

### ب) مراقبة الأخطاء والتحليلات (Vercel Logs, Sentry, Vercel Analytics)
- **سجلات Vercel الحية:** افتح **Vercel Dashboard → Logs** وابحث عن الحدث الهيكلي:
  - `server_error` (أخطاء الخادم مع تنقيح تلقائي للأسرار وكلمات المرور).
  - `admin_setup_attempt` مع الحقول: `timestamp`, `outcome` (`success` / `failure` / `rate_limited`), `status`, `reason`, `ip`, `email`.
  - `cron_backup_completed` في جدول `audit_logs` للتحقق من نجاح النسخ الاحتياطي اليومي.
- **تفعيل Sentry (اختياري):**
  - أضف `SENTRY_DSN` (خادمي وسري) واختيارياً `VITE_SENTRY_DSN` (عام للمتصفح) في **Vercel Environment Variables** ثم أعد النشر.
  - لا يتطلب التطبيق حزم Sentry ثقيلة؛ تُرسل الأخطاء عبر Sentry Envelope API بعد تنقيح بيانات الاعتماد تلقائياً.
- **تفعيل Vercel Web Analytics (اختياري):**
  - فعّل **Analytics** من لوحة مشروع Vercel، ثم اضبط `VITE_ENABLE_VERCEL_ANALYTICS=true` وأعد النشر ليبدأ المتصفح بتحميل `/_vercel/insights/script.js` تلقائياً.
- الحماية المفروضة على الإعداد الأولي:
  - **Rate Limit:** حد أقصى **5 محاولات/دقيقة لكل IP** (يرجع `HTTP 429` مع `Retry-After`).
  - **CSRF Token:** توقيع HMAC-SHA256 مرتبط بكوكي `HttpOnly` (`fresh_setup_csrf`) و`X-CSRF-Token`.
  - **قفل تلقائي:** تُغلق نقطة الإعداد فور إنشاء أول مدير أو تعيين `SEED_ADMIN_PASSWORD`.

### ج) استكشاف الأعطال الشائعة
| العَرَض / الرمز | السبب المحتمل | الإجراء الفوري |
|---|---|---|
| `HTTP 500` أو تعطل `PostgreSQL` في `/admin/health` | رابط `DATABASE_URL` غير مضبوط أو تجاوز حدود الاتصالات | استخدم رابط **Transaction Pooler (6543)** في Supabase وتأكد من وجود `DATABASE_URL` في Vercel |
| `HTTP 503` في `/api/media/$file` أو `not_configured` في `/admin/health` | متغيرات `SUPABASE_URL` أو `SUPABASE_SERVICE_ROLE_KEY` أو `SUPABASE_STORAGE_BUCKET` ناقصة | أضف المتغيرات الثلاثة في Vercel وتأكد من وجود Bucket باسم `products` في Supabase Storage |
| `error` في فحص Supabase Storage | Bucket `products` غير موجود أو مفتاح `service_role` غير صحيح | أنشئ Bucket باسم `products` في **Supabase → Storage** وتحقق من مفتاح `service_role` |
| `HTTP 403 INVALID_CSRF` في `/admin/setup` | انتهاء صلاحية رمز CSRF (15 دقيقة) أو عدم إرسال الكوكيز | حدّث صفحة `/admin/setup` لتوليد رمز وكوكي جديدين |
| `HTTP 429 RATE_LIMITED` في `/api/admin/setup` | أكثر من 5 محاولات خلال دقيقة من نفس الـ IP | انتظر المدة المحددة في ترويسة `Retry-After` وافحص مصدر المحاولات |
| رفض Webhooks لبوابات الدفع (`401/403`) | عدم تطابق `MOYASAR_WEBHOOK_SECRET` أو `TAP_WEBHOOK_SECRET` | طابق المفتاح السري في لوحة المزود مع متغيرات بيئة Vercel |
