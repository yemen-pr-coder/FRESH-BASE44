# تدقيق قاعدة البيانات — FRESH E-Commerce (`DATABASE_AUDIT.md`)

**محرك قاعدة البيانات:** PostgreSQL (Supabase) + Drizzle ORM (`drizzle-orm` + `postgres` driver)  
**ملف المخطط المصدري:** `src/lib/db/schema.ts`  
**مجلد الترحيلات:** `drizzle/` (`0000` حتى `0004`)

---

## 1. جرد الجداول الـ 15 وتكامل القيود والفهارس

| # | اسم الجدول | الوظيفة | الفهارس والقيود الحرجة | سياسة الحذف / المراجع |
|---|---|---|---|---|
| 1 | `roles` | تعريف أدوار RBAC الـ 13 (`system_admin`..`customer`) | `name` فريد (`unique`) | أساس المرجعية لجدول `users` |
| 2 | `users` | حسابات العملاء وموظفي الإدارة | `email` فريد، فهرس `idx_users_role_active` | FK `role -> roles.name` (`restrict`/`cascade`) |
| 3 | `store_settings` | سجل وحيد (`id=1`) لإعدادات المتجر والرسوم والضريبة | قيود `CHECK` (`id=1`, `vat_rate` بين `0` و`1`, رسوم غير سالبة) | `updated_by -> users.id` (`set null`) |
| 4 | `categories` | تصنيفات هرمية مع رابط SEO | `slug` فريد، فهارس `idx_categories_parent_active`, `idx_categories_sort` | `parent_id -> categories.id` (`set null`) |
| 5 | `products` | الكتالوج مع الأسعار بالهللة وحساب `stock_available` المولد | `stock_available` عمود مولّد (`stock_actual - stock_reserved`)، قيود عدم السلبية | `category_id -> categories.id` (`restrict`) |
| 6 | `inventory_batches` | دفعات المخزون مع تواريخ الصلاحية (FEFO) والتكلفة | فهرس `idx_batches_fefo(product_id, expiry_date)`، قيود `>= 0` | `product_id -> products.id` (`cascade`) |
| 7 | `orders` | الطلبات المسعّرة خادمياً مع لقطة العنوان وحالة الدفع | `idempotency_key` فريد، فهارس العميل والحالة والرمز، قيود مالية `>= 0` | `customer_id -> users.id` (`restrict`) |
| 8 | `order_items` | بنود الطلب بالسعر المقفل خادمياً | فهرس `idx_order_items_order`، `quantity > 0`, `unit_price > 0` | `order_id -> orders.id` (`cascade`), `product_id -> products.id` (`restrict`) |
| 9 | `order_status_history` | سجل تاريخ تغير حالات الطلب (Append-only) | فهرس `idx_order_status_history_order` | `order_id -> orders.id` (`cascade`), `changed_by -> users.id` (`set null`) |
| 10 | `audit_logs` | سجل التدقيق الأمني والتشغيلي (يشمل `COD_PAYMENT_COLLECTED`, `PAYMENT_WEBHOOK_MISMATCH`, `CONTACT_MESSAGE_SUBMITTED`) | فهارس الكيان والتاريخ | `user_id -> users.id` (`set null`) |
| 11 | `promotions` | العروض الترويجية | فهرس `idx_promotions_active_created`، قيد خصم `0..100` | — |
| 12 | `stock_movements` | دفتر حركات المخزون المتزامن ذرياً مع الطلبات | فهارس المنتج والطلب | `product_id -> products.id` (`cascade`), `order_id -> orders.id` (`set null`) |
| 13 | `payment_webhook_events` | حماية Idempotency لأحداث Moyasar / Tap | فهرس فريد `uidx_payment_webhook_provider_event(provider, event_id)` | `order_id -> orders.id` (`set null`) |
| 14 | `rate_limits` | تحديد معدل الطلبات الموزع عبر Serverless Workers | مفتاح أساسي `key`، فهرس `reset_at`، قيد `count >= 1` | تنظيف دوري عبر `/api/cron/backup` |
| 15 | `password_reset_tokens` | رموز استعادة كلمة المرور المجزأة بـ SHA-256 لمرة واحدة | فهرس فريد `uidx_password_reset_tokens_hash` | `user_id -> users.id` (`cascade`) |

---

## 2. منطق المعاملات والأداء (Pooler, Timeouts & Concurrency)

1. **إعدادات الاتصال (`src/lib/db/index.ts`):**
   - تمييز تلقائي لمنفذ **Transaction Pooler (`6543`)** بتعطيل Prepared Statements (`prepare: false`)، وتحديد `max: 3` اتصالات لكل Serverless Worker، و`connect_timeout: 5` ثوانٍ، و`ssl: "require"`.
   - معالجة انقطاع الاتصال (`ECONNRESET`) وخطأ انتهاء مهلة الاستعلام (`57014` / `8000ms` stale-while-revalidate) في طبقة الكاش (`storeRepo.js` و`pgStore.server.ts`).
2. **منع التضارب والبيع الزائد (Concurrency & Oversell Prevention):**
   - دالة `placeOrderSecure` ترتب بنود الطلب حتمياً وفق `productId` قبل قفل صفوف المنتجات (`FOR UPDATE`) لمنع الـ Deadlock، ثم تخصص الدفعات غير المنتهية وفق خوارزمية **FEFO** (الأقرب انتهاءً أولاً).
   - تحديث حالة الطلب (`pgAdminUpdateOrderStatus`) وتوثيق COD (`pgAdminRecordCodCollection`) ومعالجة Webhooks (`pgApplyPaymentWebhook`) جميعها تعمل داخل `db.transaction` مع قفل `FOR UPDATE` على صف الطلب.
3. **استعادة المخزون والدفعات:**
   - عند الانتقال إلى `"cancelled"` أو `"returned"` (بشرط `order.stockDeducted === true`) يُعاد الكم إلى `products.stock_actual` وتُنشأ دفعة صالحة في `inventory_batches` وسجل `order_restore` في `stock_movements` ثم يُضبط `stockDeducted = false`.

---

## 3. أمان قاعدة البيانات وحالة التنفيذ الحي على Supabase

- **ملفات الترحيل والـ RLS:** جميع ملفات الهجرة في `drizzle/0000`..`0004` تُفعل `ENABLE ROW LEVEL SECURITY` وتسحب صلاحيات `anon` و`authenticated` عن كل الجداول الـ 15 بحيث يمر الوصول حصراً عبر الخادم (`SERVICE_ROLE` / اتصال PostgreSQL الخادمي).
- **حالة التحقق الحي (`BLOCKED` في هذه البيئة):** لم يُتح الاتصال بقاعدة بيانات Supabase الحية من محيط العمل الحالي. **الإجراء المطلوب قبل الإطلاق:**
  1. ضبط `DATABASE_URL` المباشر (منفذ `5432`) وتشغيل `npm run db:migrate && npm run check:db && npm run seed`.
  2. التحقق في Supabase SQL Editor أن `SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public';` يُظهر `rowsecurity = true` لكل الجداول الـ 15.
  3. في بيئة الإنتاج على Vercel، استخدام رابط **Transaction Pooler (منفذ `6543`)** فقط في `DATABASE_URL`.
