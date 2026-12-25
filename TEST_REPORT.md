# تقرير الاختبارات والتحقق — FRESH E-Commerce (`TEST_REPORT.md`)

**تاريخ التنفيذ:** 2026-12-24  
**بيئة الاختبار:** Node.js محلي داخل مساحة عمل المشروع (بدون اتصال `DATABASE_URL` أو `SUPABASE_URL` في هذه البيئة).

---

## 1. ملخص نتائج الاختبارات المنفذة فعلياً

| الفحص / الأداة | الأمر المنفذ | النتيجة | التفاصيل والعدد |
|---|---|---|---|
| **مجموعة اختبارات Vitest** | `npm test` (`vitest run`) | **PASS** | **23/23 ملف اختبار ناجح**، **211 اختبار ناجح**، **1 متخطى (`skipped`)** (اختبار رفع SupabaseStorage الحي المشروط بمتغيرات البيئة)، المدة الإجمالية **9.34 ثانية**. |
| **التحقق من الأنواع (TypeScript)** | `npx tsc --noEmit` | **PASS** | رمز الخروج `0` (صفر أخطاء عبر جميع ملفات `.ts`/`.js`/`.jsx`). |
| **تحقق Linter (ESLint)** | `lint_applet` (`eslint . --quiet`) | **PASS** | صفر أخطاء أو تحذيرات معطّلة. |
| **بناء الإنتاج (Nitro + Vite)** | `compile_applet` (`vite build`) | **PASS** | تم بناء الحزم للعميل والخادم بنجاح. |
| **فحص اعتماديات الأمان** | `bun audit` | **INFO (1 dev moderate)** | صفر ثغرات حرجة أو عالية؛ ثغرة متوسطة واحدة محصورة بأداة التطوير `esbuild <= 0.24.2` (`GHSA-67mh-4wv8-2f99`) عبر `drizzle-kit`/`tsx` (الإنتاج يستخدم `vite` مع `esbuild@0.28.2`). |
| **فحص HTTP الحي على الخادم المحلي** | `restart_dev_server` + `curl` على `http://127.0.0.1:3000` | **PASS** | جميع المسارات العامة، القانونية، الـ SEO، ورفض Webhooks المعطلة (`503`) اجتازت الفحص دون أي تسريب للأسرار. |

---

## 2. الاختبارات المضافة في حزمة الإطلاق (`src/lib/__tests__/productionLaunchAudit.test.js`)

أُضيفت 9 اختبارات تخصصية تغطي المتطلبات الحرجة التالية:
1. **دورة حياة الطلب (10 حالات):** التحقق من وجود الحالات الأربع الجديدة (`needs_review`, `ready_for_delivery`, `failed_delivery`, `returned`) بتوافق رجعي، ومنع أي انتقال من الحالات النهائية (`delivered`, `returned`, `cancelled`)، وتوفر التسميات العربية.
2. **منع تكرار استعادة المخزون (`canRestoreStock`):** التحقق من تغطية كلٍ من `"cancelled"` و`"returned"` عند `stockDeducted === true` فقط وإعادة تعيينها إلى `false`.
3. **توثيق تحصيل COD (`pgAdminRecordCodCollection`):** رفض المبالغ غير المطابقة، رفض الطلبات غير النقدية، رفض الطلبات الملغاة/المرتجعة، تحديث `paymentStatus` إلى `"paid"`، توليد `paymentRef`، التسجيل في `audit_logs` (`COD_PAYMENT_COLLECTED`)، وضمان Idempotency، وفحص صلاحيات RBAC.
4. **بوابات الدفع Webhooks (`PAYMENT_ENABLED=false` و`true`):** رفض بـ `503 PAYMENT_DISABLED_KYC` عند التعطيل، رفض التواقيع المزورة بـ `401`، كشف عدم تطابق المبلغ (`mismatch: true`) أو العملة غير `SAR`، ومنع خفض حالة طلب مدفوع بأحداث متأخرة فاشلة مع السماح بحالة `refunded`.
5. **أمان الطلب وFEFO وRate Limiting:** رفض المخزون منتهي الصلاحية (`hasExpiredOnlyStock: true`)، تجاهل الأسعار والرسوم المزورة، رفض مدخلات `placeOrderSecure` الخاطئة، وتطبيق حدود المعدل على `placeOrder` و`submitContactMessage`.
6. **تناسق الإعدادات والبيئة:** مطابقة `DEFAULT_STORE_SETTINGS.email` مع `care@fresh.sa`، ربط `shipping-policy` و`terms` و`contact` بإعدادات المتجر، وخلو `.env.production.example` و`env.production.template` من أي مفاتيح أو مراجع مشاريع ثابتة.

---

## 3. نتائج فحص المسارات الحية عبر HTTP (`curl`)

| المسار | الطريقة | رمز الحالة | زمن الاستجابة | تسريب أسرار |
|---|---|---|---|---|
| `/` | GET | `200` | `3.60s` (بناء SSR أولي) | `0` |
| `/shipping-policy` | GET | `200` | `0.051s` | `0` |
| `/contact` | GET | `200` | `0.046s` | `0` |
| `/terms` | GET | `200` | `0.040s` | `0` |
| `/privacy` | GET | `200` | `0.037s` | `0` |
| `/returns` | GET | `200` | `0.035s` | `0` |
| `/about` | GET | `200` | `0.036s` | `0` |
| `/api/itime` | GET | `200` | `0.012s` | `0` |
| `/api/admin/setup` | GET | `200` | `0.009s` | `0` |
| `/robots.txt` | GET | `200` | `0.008s` | `0` |
| `/sitemap.xml` | GET | `200` | `0.007s` | `0` |
| `/api/webhooks/moyasar` | POST | `503` (`PAYMENT_DISABLED_KYC`) | `0.008s` | `0` |
| `/api/webhooks/tap` | POST | `503` (`PAYMENT_DISABLED_KYC`) | `0.007s` | `0` |

---

## 4. اختبارات لم تُنفذ لعدم توفر البيئة الخارجية (`NOT TESTED` / `BLOCKED`)

| البند | الحالة | السبب |
|---|---|---|
| اختبارات التكامل الحية على Supabase PostgreSQL (`dbAuthRbacIntegration.test.js` الشرطي + `npm run check:db`) | **BLOCKED** | عدم وجود متغير `DATABASE_URL` في هذه البيئة المعزولة. |
| اختبار رفع الصور والنسخ الاحتياطي الفعلي ضد Supabase Storage (`supabaseStorage.test.js` الحي) | **NOT TESTED** (`1 skipped`) | عدم توفر `SUPABASE_URL` و`SUPABASE_SERVICE_ROLE_KEY`. |
| اختبارات المتصفح التفاعلية E2E (Playwright) على الجوال والحاسوب | **NOT TESTED** | غير مهيأة في البيئة الحالية؛ يوصى بتشغيلها ضد Vercel Preview بعد ربط Supabase. |
| اختبارات الدفع الحي بالبطاقة / Apple Pay (Tap / Moyasar) | **BLOCKED** | بانتظار استكمال KYC/KYB ومفاتيح الإنتاج وتفعيل `PAYMENT_ENABLED=true`. |
