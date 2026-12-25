# التقرير الأمني الشامل — FRESH E-Commerce (`SECURITY_REPORT.md`)

**تاريخ التدقيق الأمني:** 2026-12-24  
**المنهجية:** مراجعة شاملة لكود الخادم والعميل، نقاط النهاية `/api/*`، دوال الخادم `server-fns.js`، طبقات الجلسات، RBAC، مدفوعات Webhooks، رفع الوسائط، فحص الحزم (`bun audit`)، وإثبات التحقق بالاختبارات (`PoC Verification`).  
**تواصل البلاغات الأمنية المعتمد:** `security@fresh.sa` (انظر `SECURITY.md`).

---

## 1. ملخص الضوابط الأمنية (12 محوراً أساسياً)

| المحور الأمني | الآلية المنفذة | الملف المصدري | الحالة |
|---|---|---|---|
| **1. الجلسات والتشفير** | كوكيز `HttpOnly` + `SameSite=Lax` (`Secure` في HTTPS) موقعة بـ HMAC-SHA256، وإلزامية `SESSION_SECRET >= 32` حرفاً في الإنتاج (تنهار بأمان بدل استخدام مفتاح ضعيف). | `src/lib/session.server.js` | **PASS** |
| **2. كلمات المرور والاستعادة** | تجزئة `scrypt` بملح عشوائي 16 بايت، واستعادة كلمة المرور برمز عشوائي يُخزن مجزأً بـ SHA-256 في `password_reset_tokens` لمرة واحدة (30 دقيقة) مع منع كشف الحسابات (Anti-Enumeration). | `src/lib/session.server.js`, `src/lib/passwordReset.server.js` | **PASS** |
| **3. التحكم بالوصول (RBAC)** | 13 دوراً و12 صلاحية دقيقة. جميع دوال الإدارة ومسارات `/api/admin/*` تتحقق من الجلسة الحية (`is_active` + `role` من DB بذاكرة 60ث مع إبطال فوري). | `src/lib/rbac.js`, `src/lib/auth-middleware.js`, `src/lib/server-fns.js` | **PASS** |
| **4. قفل الإعداد الأولي** | `/api/admin/setup` محمي بـ CSRF مزدوج (Cookie + Header HMAC)، ومعدل 5 محاولات/دقيقة لكل IP، ويُقفل تلقائياً فور وجود أي مدير أو تعيين `SEED_ADMIN_PASSWORD`. | `src/routes/api/admin.setup.js`, `src/lib/adminSetup.server.js` | **PASS** |
| **5. الحماية من CSRF وRate Limit** | فحص `Origin`/`Host` (`isSameOriginIfPresent`) على نقاط المصادقة و`X-Requested-With` على رفع الصور، وحدود معدل موزعة في جدول `rate_limits` بـ PostgreSQL (تعمل عبر Workers متعددة). | `src/lib/session.server.js`, `src/routes/api/admin.upload-image.js` | **PASS** |
| **6. أمان الطلب والتسعير** | احتساب الأسعار والخصم وضريبة القيمة المضافة والحد الأدنى ورسوم التوصيل يتم خادمياً بالكامل من `products` و`store_settings`، مع منع التضارب بـ `FOR UPDATE` و`idempotencyKey`. | `src/lib/services/orderService.ts`, `src/lib/inventory.js` | **PASS** |
| **7. أمان المدفوعات وWebhooks** | تعطيل افتراضي `PAYMENT_ENABLED=false` (إرجاع `503 PAYMENT_DISABLED_KYC`)، تحقق HMAC-SHA256 للتواقيع، Idempotency بجدول `payment_webhook_events`، ومطابقة صارمة للمبلغ بالهللة والعملة `SAR` ومنع خفض حالة طلب مسدد. | `src/lib/payments/gateway.server.js`, `src/routes/api/webhooks.*.js`, `src/lib/server/pgStore.server.ts` | **PASS** |
| **8. تحصيل الدفع عند الاستلام (COD)** | يتطلب صلاحيات إدارة الطلبات/المالية/التوصيل، يرفض الطلبات غير النقدية أو الملغاة/المرتجعة، يطابق المبلغ، ويسجل `COD_PAYMENT_COLLECTED` في `audit_logs`. | `src/lib/server-fns.js`, `src/lib/server/pgStore.server.ts` | **PASS** |
| **9. رفع الوسائط** | فحص التوقيع الثنائي للملفات (Magic Bytes: PNG/JPEG/WebP/AVIF فقط — منع SVG والملفات التنفيذية)، حد أقصى 2MB، وتسمية UUID تمنع Path Traversal. | `src/lib/mediaStore.server.js`, `src/routes/api/admin.upload-image.js` | **PASS** |
| **10. النسخ الاحتياطي المجدول** | `/api/cron/backup` محمي بـ `Bearer <CRON_SECRET>` (`timingSafeEqual`، لا يقل عن 16 حرفاً)، يحفظ في حاوية **خاصة** ويستبعد `users.password_hash` و`password_reset_tokens` و`rate_limits`. | `src/routes/api/cron.backup.js` | **PASS** |
| **11. عزل الأسرار والتسجيل** | لا يوجد أي سر مسبوق بـ `VITE_`. تنقيح تلقائي لروابط `postgresql://` وترويسات `Authorization` في `sanitizeDbErrorMessage` و`monitoring.server.js`. | `src/lib/db/index.ts`, `src/lib/monitoring.server.js`, `.env.production.example` | **PASS** |
| **12. تدقيق الحزم** | فحص `bun audit` يظهر **0 ثغرات حرجة أو عالية**؛ ثغرة متوسطة واحدة في `esbuild <= 0.24.2` (`GHSA-67mh-4wv8-2f99`) محصورة في `drizzle-kit`/`tsx` أثناء التطوير ولا تشمل وقت تشغيل الإنتاج (`vite` يعتمد `0.28.2`). | `package.json` | **PASS (Risk Accepted Dev-Only)** |

---

## 2. توثيق التحقق من الإصلاحات والحدود الأمنية (PoC Verification)

- **الاختبارات الآلية المنفذة (`npm test` -> 211 passed):**
  - **تزوير الأسعار ورسوم التوصيل:** `checkoutSecurity.test.js` يثبت تجاهل أي `totalHalalas` أو `deliveryFeeHalalas` مُرسَل من العميل.
  - **صلاحيات RBAC وإلغاء الجلسة الفوري:** `integrationChecks.test.js` و`dbAuthRbacIntegration.test.js` يثبتان رفض `customer`/`driver`/`viewer`/`accountant` (HTTP `403`) عند محاولة رفع صور أو تغيير إعدادات، وطرد المستخدم المعطّل (`isActive = false`) بـ `401` من `/api/auth/me`.
  - **تزوير Webhooks وعدم تطابق المبالغ:** `productionLaunchAudit.test.js` يثبت إرجاع `503` عند `PAYMENT_ENABLED=false`، و`401` عند توقيع خاطئ، ومنع التحديث مع `mismatch: true` عند دفع 100 هللة لطلب قيمته 5000 هللة أو عملة `USD`، ومنع خفض حالة طلب `paid` إلى `failed`.
  - **فحص الاستجابات الحية (`curl`):** جميع المسارات العامة (`/`، `/contact`، `/shipping-policy`، `/terms`، `/privacy`، `/returns`، `/about`) لم تحتوِ على أي تسريب لـ `SESSION_SECRET` أو `DATABASE_URL` أو `SUPABASE_SERVICE_ROLE_KEY`.
- **البنود المعتمدة على البنية الخارجية (`BLOCKED`):**
  - التحقق العملي من RLS على مشروع Supabase الفعلي بعد تشغيل `npm run db:migrate`.
  - التحقق من ترويسات HTTPS/HSTS وتوزيع متغيرات البيئة على Vercel Production Dashboard.
