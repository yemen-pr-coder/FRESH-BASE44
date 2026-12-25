# دليل النشر والتشغيل السحابي — FRESH E-Commerce (`DEPLOYMENT_GUIDE.md`)

هذا الدليل يوضح الخطوات العملية الكاملة لنشر منصة **FRESH** على **Supabase + Vercel (Nitro)** بأمان وموثوقية، وإغلاق البنود المعلّقة (`BLOCKED`).

---

## 1. المتطلبات المسبقة على Supabase

1. **إعداد قاعدة البيانات (PostgreSQL):**
   - احصل على رابطي الاتصال من **Supabase Dashboard → Project Settings → Database → Connection String**:
     - **Session Pooler (منفذ `5432`) أو Direct Connection:** يُستخدم **فقط** لتشغيل الترحيلات (`npm run db:migrate`) وفحص الصحة (`npm run check:db`) والبذرة (`npm run seed`).
     - **Transaction Pooler (منفذ `6543` مع `sslmode=require`):** يُستخدم في متغير **`DATABASE_URL`** على **Vercel Production & Preview** (التطبيق يكتشف تلقائياً منفذ `6543` ويعطّل `prepare` ويحد الاتصالات إلى `max: 3` لكل Worker).
2. **تطبيق الترحيلات والبذرة الأولية من بيئة محلية متصلة:**
   ```bash
   # استخدم رابط المنفذ 5432 مؤقتاً أثناء الترحيل:
   export DATABASE_URL="postgresql://postgres.<PROJECT_REF>:<PASSWORD>@aws-0-<REGION>.pooler.supabase.com:5432/postgres?sslmode=require"
   export SEED_ADMIN_EMAIL="admin@fresh.sa"
   export SEED_ADMIN_PASSWORD="<STRONG_PASSWORD>"

   npm run db:migrate
   npm run check:db
   npm run seed
   ```
3. **التحقق من تفعيل Row Level Security (RLS):**
   - افتح **Supabase → SQL Editor** ونفّذ:
     ```sql
     SELECT tablename, rowsecurity
     FROM pg_tables
     WHERE schemaname = 'public'
     ORDER BY tablename;
     ```
   - تأكد أن جميع الجداول الـ 15 تعيد `rowsecurity = true`.
4. **إعداد حاويات التخزين (Supabase Storage):**
   - أنشئ حاوية **عامة (`Public`)** باسم **`products`** لصور المنتجات (بحد أقصى 2MB وصيغ `image/png, image/jpeg, image/webp, image/avif`).
   - أنشئ حاوية **خاصة (`Private`)** باسم **`backups`** للنسخ الاحتياطي اليومي (ينشئها `/api/cron/backup` تلقائياً إن كانت غير موجودة).

---

## 2. إعداد النشر على Vercel (Nitro Preset)

1. اربط مستودع GitHub في **Vercel Dashboard** واترك Framework على **`Nitro`** (محدد تلقائياً في `vercel.json` و`vite.config.js`).
2. اضبط جميع متغيرات البيئة في **Vercel → Project → Settings → Environment Variables** وفق الدليل **`ENVIRONMENT_VARIABLES.md`** وملف **`.env.production.example`**.
   - تأكد من تعيين **`PAYMENT_ENABLED=false`** حالياً لحين اكتمال التوثيق التجاري KYC/KYB.
   - تأكد من توليد **`SESSION_SECRET`** (بطول 32+ حرفاً) و**`CRON_SECRET`** (بطول 16+ حرفاً).
3. ادفع التغييرات إلى GitHub (`git push`) ثم نفّذ **Redeploy** (يفضّل أول مرة بدون Build Cache بعد تحديث المتغيرات).
4. **مهمة Cron التلقائية:**
   - يقرأ Vercel ملف `vercel.json` ويشغّل **`GET /api/cron/backup`** يومياً الساعة **`03:00 UTC`** مرسلاً ترويسة `Authorization: Bearer <CRON_SECRET>`.

---

## 3. فحوصات ما بعد النشر (Post-Deploy Smoke Verification)

بعد اكتمال النشر على `https://fresh-base-44.vercel.app/` (أو النطاق الرسمي):

1. افتح **`/`**، **`/shipping-policy`**، **`/contact`**، **`/terms`**، **`/privacy`**، **`/returns`**, **`/about`** وتأكد من رمز `200 OK` وظهور البيانات من `store_settings`.
2. سجّل الدخول بحساب المدير عبر `/login` ثم افتح **`/admin/health`**:
   - تحقق من `Database: healthy` مع زمن استجابة منخفض.
   - تحقق من `Supabase Storage: ok`.
   - تحقق من `Payment: standby` (`PAYMENT_ENABLED=false`).
3. اختبر رفع صورة منتج في `/admin/products` وتأكد من ظهورها من Supabase CDN.
4. اختبر نموذج `/contact` ثم راجع ظهوره في `/admin/audit-logs` (`CONTACT_MESSAGE_SUBMITTED`).
5. اختبر إنشاء طلب COD وتحديث حالته في `/admin/orders` وتوثيق التحصيل (`توثيق تحصيل المبلغ`).
6. اختبر حماية الدفع:
   ```bash
   curl -i -X POST https://fresh-base-44.vercel.app/api/webhooks/moyasar -d '{}'
   # المتوقع: HTTP 503 PAYMENT_DISABLED_KYC
   ```

---

## 4. خطوات التراجع السريع عند الطوارئ (Rollback)

راجع **`RUNBOOK.md`** لتفاصيل التراجع الفوري عبر `Vercel Deployments → Promote to Production` واستعادة قاعدة البيانات عبر `Supabase PITR` أو حاوية `backups`.
