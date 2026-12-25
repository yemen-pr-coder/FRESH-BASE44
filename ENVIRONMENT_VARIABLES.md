# دليل متغيرات البيئة — FRESH E-Commerce (`ENVIRONMENT_VARIABLES.md`)

مرجع التهيئة النظيف: **`.env.production.example`** و**`env.production.template`** (لا تضع أي مفاتيح حقيقية داخل المستودع أو في أي متغير يبدأ بـ `VITE_`).

---

## 1. المتغيرات الخادمية الحساسة (Server-Only — يُمنع إضافتها بـ `VITE_`)

| المتغير | إلزامي؟ | الوصف والمواصفات |
|---|---|---|
| `DATABASE_URL` | **نعم (إلزامي للإنتاج)** | رابط اتصال PostgreSQL. استخدم **Transaction Pooler (منفذ `6543`, `sslmode=require`)** على Vercel Runtime، ومنفذ `5432` عند تشغيل `db:migrate` / `seed`. |
| `SESSION_SECRET` | **نعم (إلزامي للإنتاج)** | مفتاح HMAC-SHA256 لتوقيع كوكيز الجلسات بطول **32 حرفاً فأكثر** (مثال توليد: `openssl rand -hex 32`). |
| `SUPABASE_URL` | **نعم** | عنوان مشروع Supabase (`https://<PROJECT_REF>.supabase.co`). |
| `SUPABASE_SERVICE_ROLE_KEY` | **نعم** | مفتاح `service_role` للرفع الإداري إلى حاوية `products` ورفع النسخ الاحتياطية الخاصة في `backups`. **سري للغاية.** |
| `SUPABASE_STORAGE_BUCKET` | موصى به | اسم حاوية الصور العامة (الافتراضي: `products`). |
| `SUPABASE_BACKUP_BUCKET` | موصى به | اسم حاوية النسخ الاحتياطي الخاصة (الافتراضي: `backups`). |
| `SEED_ADMIN_EMAIL` | عند البذرة | بريد المدير الأول الذي ينشئه `npm run seed`. |
| `SEED_ADMIN_PASSWORD` | عند البذرة | كلمة مرور المدير الأول (وتقفل تلقائياً `/api/admin/setup` عند تعيينها). |
| `CRON_SECRET` | **نعم للنسخ المجدول** | توكن عشوائي بطول **16 حرفاً فأكثر** يرسله Vercel Cron في `Authorization: Bearer <CRON_SECRET>` إلى `/api/cron/backup`. |
| `PAYMENT_ENABLED` | **نعم** | أبقِهِ **`false`** حتى إتمام KYC/KYB وإدخال مفاتيح الإنتاج والـ Webhook Secret. عند `false` تعيد مسارات الدفع والـ Webhook الرمز `503`. |
| `PAYMENT_PROVIDER` | عند التفعيل | المزود النشط: `moyasar` أو `tap`. |
| `MOYASAR_SECRET_KEY` | عند التفعيل | المفتاح السري لموياسر (خادمي). |
| `MOYASAR_WEBHOOK_SECRET` | عند التفعيل | سر التحقق HMAC-SHA256 لتوقيع `x-moyasar-signature`. |
| `TAP_SECRET_KEY` | عند التفعيل | المفتاح السري لبوابة Tap (خادمي). |
| `TAP_WEBHOOK_SECRET` | عند التفعيل | سر التحقق HMAC-SHA256 لتوقيع `hashstring`. |
| `RESEND_API_KEY` | اختياري (للاستعادة) | مفتاح Resend لإرسال روابط استعادة كلمة المرور. عند غيابه يُرجع `/api/auth/forgot-password` حالة `503 EMAIL_NOT_CONFIGURED` بصدق. |
| `RESEND_FROM_EMAIL` | اختياري | عنوان المرسل (مثال: `FRESH <noreply@fresh.sa>`). |
| `SENTRY_DSN` | اختياري | رابط Sentry لتتبع أخطاء الخادم عبر Envelope API مع تنقيح تلقائي للأسرار. |
| `APP_URL` | اختياري | النطاق الأساسي في الخادم عند غياب `VITE_SITE_URL`. |

---

## 2. المتغيرات العامة الآمنة للمتصفح (`VITE_*` — عامة في الحزمة)

| المتغير | إلزامي؟ | الوصف |
|---|---|---|
| `VITE_SITE_URL` | **موصى به** | النطاق الرسمي للمتجر (مثل `https://fresh-base-44.vercel.app` أو `https://fresh.sa`) لبناء `canonical` و`sitemap.xml` و`robots.txt`. |
| `VITE_SUPABASE_URL` | **نعم** | رابط مشروع Supabase العام لتحميل الصور مباشرة من CDN وتفعيل `<link rel="preconnect">`. |
| `VITE_SUPABASE_STORAGE_BUCKET` | موصى به | يجب أن يطابق `products`. |
| `VITE_SUPABASE_IMAGE_TRANSFORM` | اختياري | `false` افتراضياً؛ اجعله `true` فقط على خطة Supabase Pro لتفعيل تحويلات `/render/image`. |
| `VITE_MOYASAR_PUBLISHABLE_KEY` | عند التفعيل فقط | المفتاح العام لموياسر (غير سري). |
| `VITE_SENTRY_DSN` | اختياري | DSN العام للمتصفح إن أردت تفعيل تتبع أخطاء الواجهة. |
| `VITE_ENABLE_VERCEL_ANALYTICS` | اختياري | `false` افتراضياً؛ `true` لتحميل `/_vercel/insights/script.js`. |
