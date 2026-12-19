# خارطة المهام القادمة (TODO)

## المنجز (P0 & P1)
- [x] إزالة الارتباط بـ `@base44/vite-plugin` و`base44:document` وإضافة اختصار `@/` في `vite.config.js`.
- [x] إعداد النشر على Vercel عبر Nitro (`preset: "vercel"`).
- [x] نظام الصلاحيات الدقيق (RBAC) للأدوار الأربعة والسبع صلاحيات وإدارة `/admin/users`.
- [x] رفع الصور بالسحب والإفلات والاقتصاص وضغط WebP/AVIF وربطها بالمتغيرات (`kg` / `half_kg` / `box`).
- [x] تهيئة بوابتي الدفع (Moyasar / Tap) مع Webhooks مقفلة افتراضياً بـ `PAYMENT_ENABLED=false` وصفحة `/payments-soon`.
- [x] سكربتات `npm run db:push` و`npm run seed` وصفحة الإعداد الأولي `/admin/setup` واختبارات التكامل.

## المنجز (P2)
- [x] إضافة `db:generate` و`db:migrate` لترحيلات الإنتاج مع مجلد `drizzle/` وتحديث `README.md`.
- [x] تحصين `/api/admin/setup` بـ Rate Limiting (5 محاولات/دقيقة لكل IP) وCSRF Token وسجل تدقيق مهيكل.
- [x] ربط Object Storage (Cloudflare R2 بتوقيع AWS SigV4) في `mediaStore.server.js` و`/api/admin/upload-image` و`/api/media/$file`.
- [x] إعادة تسمية جميع المراجع التاريخية المتبقية (`authClient.js` و`auth` و`authRequestMiddleware` و`getAuth`) وتحديث الاختبارات.
- [x] إضافة دليل التشغيل والطوارئ `RUNBOOK.md` ولوحة مراقبة صحة النظام `/admin/health`.

---

## مهام مستقبلية (P3)
- [ ] ترقية حزمة `"nitro": "^3.0.261211-rc"` في `package.json` إلى الإصدار المستقر (`stable`) فور صدوره رسمياً وإعادة اختبار `npm run build` و`.vercel/output`.
