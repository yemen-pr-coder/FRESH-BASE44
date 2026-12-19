# سجل التغييرات — CHANGELOG

جميع التغييرات الجوهرية في منصة **FRESH** للتجارة الإلكترونية (فواكه وخضروات وورقيات طازجة) موثّقة في هذا الملف وفق منهجية Semantic Versioning.

## [1.0.0] — 2026-12-19

### الإطلاق الأولي والتحسينات الإنتاجية (P0 + P1 + P2)

#### المميزات والعمارة
- **منصة متكاملة مستقلة (TanStack Start + React 19 + Nitro Vercel preset + Drizzle ORM + PostgreSQL/Supabase)**:
  - واجهة متجر عربية RTL متجاوبة (SSR للمسارات العامة، JSON-LD، خريطة موقع `sitemap.xml`، وملف `robots.txt` مع وسوم `noindex, nofollow` على الصفحات الحساسة).
  - تدفقات شراء حقيقية للعملاء المسجلين وللشراء كضيف عبر تتبع الطلبات برمز الطلب (`/track-order` و `/orders`).
  - لوحة إدارة متكاملة (`/admin/*`) مع صلاحيات RBAC دقيقة لـ 13 دوراً و12 صلاحية، محمّلة بشكل كسول (`lazyRouteComponent`) لتقليص حجم الحزمة الأولية للعملاء.
- **تخزين الوسائط عبر Supabase Storage**:
  - رفع الصور مع التحقق من Magic Bytes، تحديد الحجم الأقصى (2MB)، وتوليد مسارات UUID آمنة.
  - حل روابط الصور مباشرة نحو CDN الخاص بـ Supabase (`VITE_SUPABASE_URL`) بدون إعادة توجيه 302 عند تهيئة المتغيرات العامة.
- **إدارة الطلبات والمخزون**:
  - ترقيم صفحات الطلبات على الخادم في `pgAdminListOrders` و `adminListOrders` (`page`, `limit=20`, فلاتر الحالة والبحث).
  - سجل حركات المخزون (`stock_movements`) متزامن ذرياً عند إنشاء وإلغاء الطلبات.
- **استعادة كلمة المرور عبر البريد الإلكتروني (Resend)**:
  - جدول `password_reset_tokens` مع تشفير SHA-256 للرموز، صلاحية 30 دقيقة، واستهلاك ذري لمرة واحدة فقط.
  - نقاط النهاية `/api/auth/forgot-password` و `/api/auth/reset-password` مع حماية CSRF وحد معدل الطلبات (`rate_limits`).

#### الأمان والاستقرار
- اشتراط `SESSION_SECRET` بطول لا يقل عن 32 حرفاً في بيئة الإنتاج مع جلسات HttpOnly موقعة بـ HMAC-SHA256 وتجزئة كلمات المرور عبر `scrypt`.
- التحقق الحي من حالة المستخدم (`is_active`) ودوره (`role`) من قاعدة البيانات مع ذاكرة تخزين مؤقتة 60 ثانية وإبطال فوري عند التعديل.
- نقل تحديد معدل الطلبات (Rate Limiting) إلى جدول `rate_limits` في PostgreSQL لتوحيد الحماية عبر Workers متعددة.
- حماية CSRF (`isSameOriginIfPresent`) على مسارات تسجيل الدخول والتسجيل وتسجيل الخروج واستعادة كلمة المرور.
- تفعيل Row Level Security (`ENABLE ROW LEVEL SECURITY`) وسحب صلاحيات `anon`/`authenticated` على جميع الجداول الـ 15 في قاعدة البيانات.
- منع تكرار أحداث الدفع (Webhook Idempotency) لبوابتي Moyasar و Tap في PostgreSQL (`payment_webhook_events`) وفي المخزن المحلي الاحتياطي (`localStore`).
