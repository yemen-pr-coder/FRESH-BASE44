# FRESH — متجر الفواكه والخضروات الطازجة (النسخة الإنتاجية المستقلة)

**FRESH** منصة تجارة إلكترونية سعودية (Arabic-first RTL) متخصصة في بيع الفواكه والخضروات والورقيات والتمور الطازجة بالريال السعودي (الهللات الصحيحة لضمان دقة الحسابات).

- **الإطار التقني:** React 19 · TanStack Start / Router (SSR) · Nitro (`preset: "vercel"`, Build Output API v3) · Tailwind CSS · Drizzle ORM + PostgreSQL / Supabase (`postgres`) · Supabase Storage · Vitest.
- **الاستقلالية:** المشروع مستقل تماماً عن Base44 (بدون `@base44/vite-plugin` أو ملفات/تسميات تابعة لها، وبدون الاعتماد على `DANGEROUSLY_DEPLOY_VULNERABLE_TANSTACK_START_XSS`).

---

## 1. الربط الكامل مع Supabase (Direct 5432 vs Transaction Pooler 6543)

يستخدم المتجر نوعين مختلفين من سلاسل الاتصال بـ **Supabase PostgreSQL**:

| نوع الاتصال | المنفذ | أين يُستخدم؟ | لماذا؟ |
|---|---|---|---|
| **Direct Connection** | `5432` | جهازك المحلي فقط لـ `db:migrate` و`seed` | يدعم أوامر DDL والترحيلات الكاملة بشكل مباشر ومستقر |
| **Transaction Pooler (Supavisor)** | `6543` | بيئة **Vercel Serverless** (`DATABASE_URL` في الإنتاج) | يجمّع الاتصالات بين دوال Serverless (`prepare: false`, `max: 3`, `ssl: "require"`) ويمنع استنفاد اتصالات القاعدة |

### أ) كيف تحصل على السلسلتين من Supabase Dashboard
1. افتح مشروعك في **Supabase Dashboard**.
2. اضغط على زر **`Connect`** في الشريط العلوي (أو افتح **Project Settings → Database**).
3. لنسخ **رابط الترحيل المحلي (`Direct`)**: اختر `Direct connection` (المنفذ `5432`)، وانسخ الرابط بصيغة `URI`:
   ```text
   postgresql://postgres:<PASSWORD>@db.<PROJECT_REF>.supabase.co:5432/postgres?sslmode=require
   ```
4. لنسخ **رابط التشغيل على Vercel (`Transaction Pooler`)**: اختر `Transaction pooler` (المنفذ `6543`)، وانسخ الرابط بصيغة `URI`:
   ```text
   postgresql://postgres.<PROJECT_REF>:<PASSWORD>@aws-0-<REGION>.pooler.supabase.com:6543/postgres?sslmode=require
   ```

> **تحذيرات أمنية وتشغيلية صارمة:**
> - **لا تضع سلسلة Direct (`5432`) داخل متغيرات Vercel** أبداً؛ لأن تشغيل الدوال المتزامنة عليه يستنفد الحد الأقصى لاتصالات PostgreSQL سريعاً. ضع رابط **Transaction Pooler (`6543`)** فقط في Vercel.
> - **لا ترفع ملف `.env` إلى GitHub** أبداً؛ ملف `.gitignore` يستثنيه بالفعل، لكن تأكد دائماً قبل أي `git push` من عدم وجود بيانات حساسة متعقّبة.
> - **`SUPABASE_SERVICE_ROLE_KEY` سري للغاية — لا تضعه في `VITE_*`** أبداً.

### ب) خطوات التأسيس المحلي لقاعدة Supabase (تُنفّذ بالترتيب)
```bash
# 1) تثبيت التبعيات
npm install

# 2) تجهيز ملف البيئة المحلي وإدخال رابط Direct (منفذ 5432) في DATABASE_URL
cp .env.example .env

# 3) تطبيق الترحيلات المعتمدة في drizzle/ (13 جدولاً + تفعيل Strict RLS على الكل)
npm run db:migrate

# 4) زرع الأدوار والفئات والمنتجات وحساب المدير الأول (من SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD)
npm run seed

# 5) التحقق من الاتصال وزمن الاستجابة وتطابق الجداول والـ RLS
npm run check:db
```

> **الفرق بين التطوير والإنتاج في Drizzle:**
> - في التطوير السريع على قاعدة محلية فقط يمكنك استخدام `npm run db:push`.
> - مع **Supabase** والإنتاج استخدم دائماً **`npm run db:generate`** (عند تعديل `schema.ts`) ثم **`npm run db:migrate`** لتطبيق ترحيلات `drizzle/`.

---

## 2. متغيرات البيئة (Environment Variables)

| المتغير | إلزامي؟ | الوصف والنطاق |
|---|---|---|
| `DATABASE_URL` | إلزامي للإنتاج | محلياً للترحيل: `Direct (5432)` — على Vercel للتشغيل: `Transaction Pooler (6543)`. خادمي فقط. |
| `SUPABASE_URL` | إلزامي لتخزين الصور | رابط مشروع Supabase (مثل `https://itmaktnwjgrqekokcjjt.supabase.co`). |
| `SUPABASE_SERVICE_ROLE_KEY` | إلزامي لتخزين الصور | مفتاح `service_role` من **Supabase → Settings → API**. خادمي وسري للغاية — لا تضعه في `VITE_*`. |
| `SUPABASE_STORAGE_BUCKET` | إلزامي لتخزين الصور | اسم حاوية الصور في Supabase Storage (الافتراضي: `products`). |
| `SESSION_SECRET` | إلزامي في الإنتاج | مفتاح سري (32 بايت عشوائية على الأقل عبر `openssl rand -hex 32`) لتوقيع جلسات `HttpOnly` ورموز CSRF. |
| `SEED_ADMIN_EMAIL` | اختياري | بريد حساب المدير الذي ينشئه `npm run seed` (الافتراضي: `admin@fresh.sa`). |
| `SEED_ADMIN_PASSWORD` | اختياري | كلمة مرور المدير الأول عند التشغيل عبر `npm run seed` (وإلا يُستخدم `/admin/setup`). |
| `VITE_SITE_URL` | موصى به للـ SEO | النطاق العام للمتجر (مثل `https://fresh.sa`) لبناء `canonical` و`sitemap.xml`. |
| `PAYMENT_ENABLED` | اختياري (`false`) | تفعيل الدفع الإلكتروني (`true` فقط بعد إتمام توثيق KYC/KYB). |
| `PAYMENT_PROVIDER` | اختياري (`moyasar`) | مزود الدفع: `moyasar` أو `tap`. |
| `MOYASAR_SECRET_KEY` | عند تفعيل Moyasar | المفتاح السري لبوابة ميسر (خادمي فقط). |
| `MOYASAR_WEBHOOK_SECRET` | عند تفعيل Moyasar | مفتاح التحقق من تواقيع Webhook لميسر (HMAC-SHA256). |
| `VITE_MOYASAR_PUBLISHABLE_KEY` | عند تفعيل Moyasar | المفتاح العام لبوابة ميسر للواجهة. |
| `TAP_SECRET_KEY` | عند تفعيل Tap | المفتاح السري لبوابة Tap Payments (خادمي فقط). |
| `TAP_WEBHOOK_SECRET` | عند تفعيل Tap | مفتاح التحقق من `hashstring` لـ Webhooks من Tap. |

---

## 3. النشر على Vercel (Supabase Pooler + Supabase Storage + Nitro)

1. **إتمام الترحيل والزرع محلياً أولاً:** شغّل `npm run db:migrate` و`npm run seed` و`npm run check:db` باستخدام رابط Direct (`5432`).
2. **إعداد حاوية الصور في Supabase Storage:** اتبع الخطوات في القسم 5 أدناه لإنشاء Bucket باسم `products`.
3. **إضافة متغيرات البيئة في Vercel (`Settings → Environment Variables`):**
   - `DATABASE_URL` ← **رابط Transaction Pooler (`6543`)** حصراً.
   - `SUPABASE_URL` ← رابط مشروع Supabase (`https://itmaktnwjgrqekokcjjt.supabase.co`).
   - `SUPABASE_SERVICE_ROLE_KEY` ← مفتاح `service_role` (خادمي فقط).
   - `SUPABASE_STORAGE_BUCKET` ← `products`.
   - `SESSION_SECRET` ← قيمة عشوائية بطول 32+ بايت.
   - `VITE_SITE_URL` ← نطاق متجرك النهائي.
   - `PAYMENT_ENABLED=false` (إلى حين استكمال توثيق KYC/KYB).
4. **النشر وفحص الجاهزية:**
   - نفّذ **Deploy / Redeploy** في Vercel (يبني Nitro تلقائياً مخرجات `.vercel/output`).
   - افتح **`/admin/health`** للتحقق الحي من اتصال PostgreSQL (`SELECT 1`) وحاوية **Supabase Storage** (`ok` / `error` / `not_configured`) وحالة بوابة الدفع. راجع **`RUNBOOK.md`** لإجراءات التشغيل والطوارئ.

---

## 4. نظام الصلاحيات الدقيق (RBAC)

تُفرض الصلاحيات في مسارات لوحة الإدارة (`/admin/*`) وفي جميع دوال الخادم (`server-fns.js`) ونقاط الـ API الإدارية:

| الدور (`role`) | الوصف | الصلاحيات الممنوحة |
|---|---|---|
| `system_admin` / `owner` / `admin` | مدير النظام / المالك | جميع الصلاحيات الـ 12 (`products.*`, `orders.*`, `inventory.manage`, `purchasing.manage`, `finance.view`, `delivery.manage`, `settings.edit`, `users.manage`, `audit.view`) |
| `manager` | مدير المتجر | كل الصلاحيات عدا `users.manage` |
| `warehouse` | إدارة المستودع | `products.edit`, `orders.view`, `orders.manage`, `inventory.manage` |
| `purchasing` | المشتريات والتوريد | `products.create`, `products.edit`, `inventory.manage`, `purchasing.manage` |
| `sales` | المبيعات والعروض | `products.edit`, `orders.view`, `orders.manage` |
| `accountant` | المحاسبة والمالية | `orders.view`, `finance.view`, `audit.view` |
| `delivery_supervisor` / `driver` | التوصيل والمناديب | `orders.view`, `delivery.manage` (و`orders.manage` للمشرف) |
| `staff` | موظف تشغيل | `products.edit`, `orders.view`, `orders.manage`, `inventory.manage` |
| `viewer` | مراقب (قراءة فقط) | `orders.view` فقط |
| `customer` | عميل المتجر | بدون وصول للوحة `/admin` |

يمكن للمدير (`admin` / `owner` / `system_admin`) إدارة أدوار الفريق من صفحة **`/admin/users`**.

---

## 5. تخزين ورفع صور المنتجات (`Supabase Storage + WebP / AVIF`)

### خطوات إنشاء وإعداد Bucket في Supabase:
1. افتح **Supabase Dashboard → Storage → New bucket**.
2. أدخل الاسم **`products`**.
3. فعّل خيار **Public bucket** (أو استخدم Signed URLs إذا كان المستودع خاصاً).
4. أضف المتغيرات التالية في `.env` محلياً وفي **Vercel (`Settings → Environment Variables`)**:
   - `SUPABASE_URL=https://itmaktnwjgrqekokcjjt.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY=<service_role_key>`
   - `SUPABASE_STORAGE_BUCKET=products`

### آلية الرفع والعرض:
- تُرفع الصور مباشرة من لوحة الإدارة (**`/admin/products`**) عبر السحب والإفلات (**Drag & Drop**) مع اقتصاص تفاعلي (`1:1`, `4:3`, `أصلي`) وضغط تلقائي في المتصفح إلى **WebP / AVIF** لكل متغير (**الصورة الرئيسية**، **كيلو**، **نصف كجم**، **كرتون**).
- يرسل المتصفح الملف إلى `POST /api/admin/upload-image` (محمي بـ RBAC + CSRF + فحص Magic Bytes + حد أقصى 2 ميجابايت + أسماء ملفات UUID آمنة).
- يُخزَّن مسار الملف (`path`) في قاعدة البيانات، ويُعرض في المتجر عبر `publicUrl` أو نقطة `/api/media/$file` (التي تحوّل إلى `publicUrl` وتُرجع `HTTP 503` إذا لم تكن متغيرات Supabase Storage مضبوطة).

---

## 6. السكربتات والأوامر

```bash
npm run dev          # تشغيل خادم التطوير على المنفذ 3000
npm run build        # بناء الإنتاج عبر Vite + Nitro (preset: vercel)
npm test             # تشغيل اختبارات Vitest (الوحدة والتكامل)
npm run lint         # فحص الكود عبر ESLint
npm run check:db     # فحص اتصال PostgreSQL (SELECT 1) والكمون والجداول وRLS
npm run db:push      # مزامنة سريعة في التطوير المحلي فقط
npm run db:generate  # توليد ملفات ترحيل Drizzle داخل drizzle/
npm run db:migrate   # تطبيق ترحيلات drizzle/ على Supabase/PostgreSQL
npm run seed         # زرع الأدوار والفئات والمنتجات والمدير
```