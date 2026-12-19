# دليل البنية الخلفية: قاعدة البيانات (PostgreSQL / Drizzle) وبوابات الدفع والصلاحيات (P1)

## 1. التحقق من `DATABASE_URL` و `postgres` / `drizzle-orm`

حزمتا `postgres` و `drizzle-orm` (إضافة إلى `drizzle-kit`) **مُستخدمة فعلياً في المشروع** وليست زائدة، وتُشكّل طبقة البيانات الأساسية عند توفر `DATABASE_URL`:

- `src/lib/db/index.ts`: تهيئة اتصال PostgreSQL عبر `postgres` و `drizzle-orm/postgres-js`.
- `src/lib/db/schema.ts`: تعريف الجداول العلائقية (`users`, `roles`, `products`, `categories`, `orders`, `order_items`, `inventory_batches`, `stock_movements`, `promotions`, `store_settings`).
- `src/lib/services/orderService.ts`: إتمام الطلبات معاملاتياً (Atomic Transaction + FEFO Batch Deduction).
- `src/lib/storeRepo.js`: التبديل الآمن بين PostgreSQL في الإنتاج والبيانات الافتراضية الآمنة في المعاينة عند غياب `DATABASE_URL`.
- `src/lib/session.server.js`: التحقق من الجلسات ومزامنة أدوار RBAC من جدول `users`.
- `drizzle.config.ts`: إدارة التهجير عبر `npm run db:push` و `npm run db:migrate`.

### متغيرات البيئة المطلوبة في الإنتاج
```env
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/fresh_db?sslmode=require
SESSION_SECRET=<random-hex-min-32-bytes>
```

---

## 2. مصفوفة الصلاحيات الدقيقة (RBAC)

| الدور (`role`) | الصلاحيات الممنوحة |
|---|---|
| `admin` | جميع الصلاحيات السبع (`products.create`, `products.edit`, `products.delete`, `orders.view`, `orders.manage`, `settings.edit`, `users.manage`) |
| `manager` | إدارة المنتجات والفئات والعروض والطلبات والإعدادات (بدون `users.manage`) |
| `staff` | `products.edit`, `orders.view`, `orders.manage` |
| `viewer` | `orders.view` فقط (قراءة لوحة الإدارة دون تعديل أو حذف) |

تُفرض الصلاحيات في مسارات `/admin/*` وفي كل `serverFn` إدارية إضافةً إلى مسار رفع الصور `/api/admin/upload-image`.

---

## 3. تفعيل بوابات الدفع (Moyasar / Tap) بعد KYC/KYB

البوابات معطّلة برمجياً بشكل آمن (`PAYMENT_ENABLED=false`) وتعيد نقاط الدفع وWebhooks رمز `503 Service Unavailable` إلى حين إتمام التوثيق:

1. أتمم التوثيق التجاري لدى **Moyasar** أو **Tap Payments**.
2. أضف المفاتيح السرية ومفتاح التحقق من الـ Webhook في متغيرات البيئة على Vercel/الخادم:
   - `PAYMENT_ENABLED=true`
   - `PAYMENT_PROVIDER=moyasar` (أو `tap`)
   - `MOYASAR_SECRET_KEY` و `MOYASAR_WEBHOOK_SECRET` (أو `TAP_SECRET_KEY` و `TAP_WEBHOOK_SECRET`)
3. وجّه Webhook في لوحة البوابة إلى:
   - Moyasar: `https://<your-domain>/api/webhooks/moyasar`
   - Tap: `https://<your-domain>/api/webhooks/tap`
