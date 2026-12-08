# FRESH Base44 — UI-1
## نظام التصميم الموحد والبنية المشتركة للواجهة

**النطاق:** تأسيس Design System فقط (المتجر + لوحة الإدارة)
**الاتجاه البصري:** Premium / Modern / Minimal / Natural
**الوضع:** Inspect → Plan → Implement → Test → Report
**الحالة:** مكتمل — تم التوقف قبل أي إعادة تصميم للمتجر أو لوحة الإدارة

---

## 1. الملفات التي تم فحصها

**نظام التصميم والثيم**
- `src/index.css` (التوكنز الحالية، بلوك `.dark`، بلوك `prefers-color-scheme`)
- `tailwind.config.js`
- `src/routes/__root.jsx` (مزوّدات الثيم والاتجاه)
- `src/lib/preferences.js` — قواعد الثيم النقية
- `src/lib/preferencesContext.jsx` — ربط الثيم بـ next-themes والتخزين
- `src/lib/__tests__/preferences.test.js`

**الشاشات المشتركة**
- `src/routes/_fresh.jsx` · `src/components/fresh/AppLayout.jsx`
- `src/components/fresh/AppHeader.jsx` · `BottomNav.jsx` · `SubHeader.jsx`
- `src/components/admin/AdminLayout.jsx` · `AdminUi.jsx`
- `src/routes/_fresh/settings.jsx` · `components/settings/*` (ThemeSelector, ThemePreview, SettingsSection, NotificationPreferences, StoreSettingsForm)
- `src/components/fresh/ProductCard.jsx` · `ProductImage.jsx` · `EmptyState.jsx`

**مكونات shadcn/ui المشتركة**
`button, badge, card, input, select, dropdown-menu, context-menu, menubar, table, pagination, alert, dialog, sheet, skeleton, tabs, breadcrumb, drawer, tooltip, toast, sonner`

**فحوص مسحية (grep) على كامل `src/`**
- ألوان ثابتة: `text-white` / `bg-white` / `#RRGGBB` → **صفر** في مكونات التطبيق
- خصائص فيزيائية `ml/mr/pl/pr` → صفر خارج `ui/`
- `framer-motion` → مستخدمة في ملف واحد فقط (`AppLayout.jsx`)
- `next-themes` → `__root.jsx`, `preferencesContext.jsx`, `sonner.jsx`

---

## 2. الملفات الجديدة والمعدلة

### جديدة
| الملف | الغرض |
|---|---|
| `src/components/shared/EmptyState.jsx` | الحالة الفارغة المرجعية (كانت في `fresh/`) |
| `src/components/shared/LoadingState.jsx` | حالة تحميل — سبينر CSS فقط |
| `src/components/shared/ErrorState.jsx` | حالة خطأ + زر إعادة المحاولة |
| `src/components/shared/IconButton.jsx` | زر أيقونة موحّد (variants + sizes 36/44/48) |
| `src/lib/__tests__/designTokens.test.js` | 7 اختبارات تحمي التوكنز من الانحراف |
| `docs/audits/FRESH_UI_1_DESIGN_SYSTEM_REPORT.md` | هذا التقرير |

### معدلة
| الملف | التغيير |
|---|---|
| `src/index.css` | إعادة بناء كاملة: توكنز ألوان/خطوط/مسافات/ظلال/طبقات/حركة + بلوك داكن واحد المصدر |
| `tailwind.config.js` | ربط كل التوكنز بأسماء Tailwind (brand, state colors, sizes, shadows, z, durations, containers) |
| `src/routes/__root.jsx` | تحميل الخطوط عبر `<link>` + preconnect، `disableTransitionOnChange`، `DirectionProvider` |
| `src/components/ui/button.jsx` | توكنز hover/active، variants، حجم `xl`، حالة `loading` |
| `src/components/ui/badge.jsx` | variants: success / warning / info / soft |
| `src/components/ui/input.jsx` | ارتفاع 40px، `bg-card`، حلقة تركيز، حالة `aria-invalid` |
| `src/components/ui/{select, dropdown-menu, context-menu, menubar, table, pagination, alert, dialog, sheet}.jsx` | تحويل الحشو/الموضع إلى خصائص منطقية (`ps/pe/start/end/text-start`) |
| `src/components/fresh/AppLayout.jsx` | إزالة `framer-motion` واستبدالها بحركة CSS، `max-w-app` |
| `src/components/fresh/AppHeader.jsx` | `bg-brand` + `z-header` |
| `src/components/fresh/BottomNav.jsx` | `z-nav` + `max-w-app` |
| `src/components/fresh/EmptyState.jsx` | أصبح re-export للمكوّن المشترك (بدون كسر أي استيراد) |
| `src/components/admin/AdminLayout.jsx` | `bg-brand` للهوية، طبقات `z-drawer/z-header/z-modal` |
| `src/components/admin/AdminUi.jsx` | حالات الطلب على توكنز دلالية (info/warning/success/destructive) |

**لم يُعدّل:** `src/components/ui/card.jsx` — يرث التوكنز الجديدة تلقائيًا، فلا حاجة لتعديله.

---

## 3. بنية Design System

```
src/index.css                 ← المصدر الوحيد للقيم (CSS Variables)
        │
        ├── :root               توكنز الوضع الفاتح + الخطوط + المقاسات
        ├── --d-*               قيم الوضع الداكن (تعريف واحد لكل لون)
        ├── .dark               ربط التوكنز بقيم --d-*
        └── @media (prefers-color-scheme: dark)
                                نفس الربط قبل الترطيب / بدون JS
        │
tailwind.config.js            ← الأسماء فقط: hsl(var(--token))
        │
src/components/ui/*           ← primitives
src/components/shared/*       ← الحالات المشتركة (empty/loading/error/icon)
src/components/fresh|admin/*  ← مكوّنات التطبيق
```

**القاعدة:** لا قيمة لون أو ظل أو نصف قطر مكتوبة داخل JSX. أي لون جديد يُضاف في `index.css` ويُربط في `tailwind.config.js`.

### التوكنز المتوفرة
| المجموعة | التوكنز |
|---|---|
| ألوان | background, foreground, card, popover, brand, primary (+hover/active), action (+hover/active), secondary, muted, accent, success/warning/info/destructive (+soft +foreground), border, input, ring, focus, chart-1..5 |
| خطوط | `--font-body`, `--font-heading`, `--font-display`, `--font-mono` |
| أحجام نص | `text-display, h1, h2, h3, body, caption, price, 2xs` (كل حجم مع line-height ووزن) |
| مسافات | `--space-gutter`, `--space-section`, `--space-page` |
| أنصاف أقطار | `--radius` + sm/md/lg/xl/2xl/pill |
| ظلال | `xs, sm, DEFAULT, md, lg, focus` (5 فقط) |
| حاويات | `max-w-app (28rem)`, `narrow (40rem)`, `content (64rem)`, `wide (80rem)` |
| طبقات | `z-header, z-nav, z-drawer, z-modal, z-toast` |
| حركة | `--duration-fast 120ms`, `base 180ms`, `slow 280ms`, `--ease-standard` |

---

## 4. الألوان والخطوط المعتمدة

### اللوحة الأساسية
| الاسم | Hex | HSL المستخدم | الاستخدام |
|---|---|---|---|
| Forest Green | `#174C3C` | `162 54% 19%` | `brand` (رأس المتجر، هوية الإدارة)، `primary` |
| Fresh Green | `#3D8B63` | `149 39% 39%` | مرجع `action` (غُمّق إلى `149 39% 33%` لتحقيق تباين AA مع النص الأبيض) |
| Soft Sage | `#DCE9DF` | `134 23% 89%` | `secondary` |
| Warm Ivory | `#F8F7F1` | `51 33% 96%` | `background` |
| Pure White | `#FFFFFF` | `0 0% 100%` | `card`, `popover` |
| Charcoal | `#202923` | `140 12% 14%` | `foreground` |

### ألوان الحالات (مستقلة عن الأخضر)
| الحالة | فاتح | داكن |
|---|---|---|
| Success | `149 45% 30%` + soft `149 40% 92%` | `149 45% 55%` + soft `149 30% 16%` |
| Warning | `32 78% 44%` (برتقالي) + soft `38 85% 92%` | `36 75% 58%` |
| Information | `205 65% 38%` (أزرق) + soft `205 70% 93%` | `205 70% 62%` |
| Error | `0 62% 45%` + soft `0 70% 95%` | `0 65% 58%` |

### الخطوط
- العربي: **IBM Plex Sans Arabic** (400/500/600/700)
- اللاتيني: **Inter** (400/500/600/700)
- الترتيب: `'Inter', 'IBM Plex Sans Arabic', system-ui…` — فيحصل اللاتيني على Inter، والعربي (والأرقام العربية) على IBM Plex تلقائيًا عبر fallback.
- التحميل عبر `<link>` + `preconnect` + `display=swap` بدل `@import` داخل CSS (يمنع تسلسل الطلب: CSS → CSS الخطوط → الملفات).
- 4 أوزان فقط لكل عائلة (كان Cairo بـ 5 أوزان).

---

## 5. المكونات المشتركة

| المكوّن | الحالة |
|---|---|
| Button | مُحسّن: hover/active/focus/disabled/loading، أحجام sm→xl |
| IconButton | **جديد**: solid/action/soft/outline/ghost/danger |
| Input | مُحسّن: focus ring، `aria-invalid`، ارتفاع 40px |
| Textarea / Select / Checkbox / Radio / Switch | موجودة ومربوطة بالتوكنز |
| Badge | مُحسّن: success/warning/info/soft/outline |
| Card | موجود، يرث `shadow-sm` + `radius-xl` |
| ProductCard | أساس موجود، بدون تغيير منطقي |
| Modal / Drawer / Dropdown / Tooltip | موجودة (dialog / vaul / radix) |
| Table / Tabs / Breadcrumbs / Pagination / Skeleton | موجودة + تصحيح RTL |
| EmptyState | **نُقل** إلى `shared/` مع الحفاظ على كل الاستيرادات |
| ErrorState | **جديد** |
| LoadingState | **جديد** (CSS spinner) |
| Toast | sonner، يتبع الثيم تلقائيًا |

**لم تُنشأ بدائل مكررة** لأي مكوّن موجود.

---

## 6. آلية Light / Dark / System

- النظام الحالي (`next-themes` + `preferencesContext`) **محفوظ كما هو** — لم يُستبدل.
- **مصدر واحد لكل لون داكن:** القيم في `--d-*` داخل `:root`، و`.dark` يربط فقط (`--background: var(--d-background)`). لا يوجد تعريفان متعارضان.
- **منع الوميض:** ثلاث طبقات —
  1. سكربت next-themes قبل الرسم.
  2. `@media (prefers-color-scheme: dark)` يعيد الربط على `:root:not(.light):not(.dark)` (بدون JS أو قبل الترطيب).
  3. `disableTransitionOnChange` يمنع انتقالات الألوان المتقطعة عند التبديل.
- **System** يعمل عبر `enableSystem` + `setTheme("system")` من `preferencesContext`.
- **الحفظ:** localStorage للزوار + `auth.updateMe({prefs})` للمسجّلين (دون تغيير).
- **لا ألوان ثابتة تختفي في الداكن:** كل لون في المكونات توكن، والحالات لها `foreground` خاص بها (مثال: `accent-foreground` داكن في الوضعين).
- اختبارات الثيم: `preferences.test.js` — **12/12 ناجحة**.

---

## 7. دعم RTL / LTR

- `<html dir="rtl">` محفوظ، و`DirectionProvider dir="rtl"` يضبط اتجاه قوائم/قوائم منسدلة Radix (`start`/`end`) بدل الافتراضي LTR.
- **صفر** خصائص فيزيائية (`ml/mr/pl/pr/left/right`) في `components/fresh`, `components/admin`, `components/settings`, `components/shared`, و`routes/`.
- تم تحويل مكونات `ui/` المشتركة إلى خصائص منطقية: `ps/pe` (dropdown, context-menu, menubar, select, alert, pagination)، `start/end` (مؤشرات الاختيار وأزرار الإغلاق)، `text-start` (رؤوس الجداول).
- الأيقونات الاتجاهية فقط (سهم الرجوع `ChevronRight`) تبقى كما هي لأنها مقصودة للـ RTL.
- الأسعار والأرقام: `formatSar` تبقى كما هي، والخط يحافظ على وضوح الأرقام المختلطة (Inter للأرقام اللاتينية، IBM Plex للعربية).
- **ملاحظة:** لا يوجد harness آلي لاختبار RTL؛ التحقق تم بفحص ثابت (grep) + مراجعة المكونات. لم يتم فحص بصري آلي (لا توجد أداة لقطات في هذه الجلسة).

---

## 8. قياسات حجم JavaScript قبل وبعد

قياس فعلي على ناتج `npm run build` (كل ملفات `.js` في `dist`):

| المقياس | قبل | بعد | الفرق |
|---|---|---|---|
| إجمالي JS | 3,954,784 بايت | **3,531,269 بايت** | **−423,515 (−10.7%)** |
| إجمالي JS مضغوط (gzip) | 1,054,393 بايت | **845,358 بايت** | **−209,035 (−19.8%)** |
| CSS (ملف واحد) | لم يُقس | 74,782 بايت | — |

**سبب الانخفاض:** إزالة `framer-motion` من `AppLayout` واستبدال انتقال الصفحة بـ CSS keyframe. تم التحقق أن `AnimatePresence` لم يعد موجودًا في `dist/client`.

**لم يُقس:** حجم CSS قبل التغيير (لم يُلتقط قبل البدء) — مسجّل هنا بصراحة.

**المكتبات:** لم تُضف أي مكتبة جديدة. `framer-motion` ما زالت في `package.json` (لم يُطلب حذفها) لكنها **لم تعد تُستورد** فلم تدخل الحزمة.

---

## 9. نتائج الاختبارات

```
npx vitest run
Test Files  9 passed (9)
     Tests  120 passed (120)
```

| الملف | العدد | النتيجة |
|---|---|---|
| `adminValidation.test.js` | 24 | ✅ |
| `inventory.test.js` | 15 | ✅ |
| `checkoutSecurity.test.js` | 16 | ✅ |
| `preferences.test.js` (الثيم) | 12 | ✅ |
| `cartUtils.test.js` | 17 | ✅ |
| `money.test.js` | 18 | ✅ |
| `storeSettings.test.js` | 8 | ✅ |
| `api.test.js` | 3 | ✅ |
| **`designTokens.test.js` (جديد)** | **7** | ✅ |

اختبارات نظام التصميم الجديدة تتحقق من:
1. كل توكن لون يستخدمه Tailwind معرّف في `:root`.
2. كل `--d-*` مُشار إليه معرّف فعلًا.
3. كل لون ثيمي له مقابل داكن (39 توكنًا).
4. `warning` و`info` ليسا بدرجة الأخضر (فصل الحالات عن الهوية).
5. وجود توكنز الخطوط/الأنصاف/الظلال/الطبقات/الحركة/الحاويات.
6. بقاء بلوك `prefers-color-scheme` قبل الترطيب.
7. احترام `prefers-reduced-motion`.

> الاختبار كشف خللًا حقيقيًا موجودًا مسبقًا: `chart-1..5` كانت مستخدمة في `tailwind.config.js` وغير معرّفة. تم تعريفها (فاتح + داكن).

**اختبارات لم تُنفّذ:** اختبارات RTL/LTR الآلية (لا توجد)، فحص Console في المتصفح (لا توجد أداة متصفح في هذه الجلسة)، قياس Core Web Vitals الفعلي.

---

## 10. نتيجة Build

```
npm run build  →  vite build  →  EXIT 0
```

**ESLint:**
```
src/lib/cartContext.jsx:16  error  Unreachable code  no-unreachable
1 problem (1 error, 0 warnings)
```
خطأ **قديم موجود قبل هذه المهمة** في `cartContext.jsx` وليس ضمن نطاق UI-1. **لم تُضف أي أخطاء جديدة.**

---

## 11. المشاكل المتبقية

1. **Core Web Vitals غير مقيسة فعليًا.** لم أقس LCP/INP/CLS، ولا أدّعي تحقيق الأهداف. ما تم فعله: تقليل JS بنسبة 10.7%، إزالة مكتبة حركة، تحميل الخطوط بـ preconnect، حركات CSS فقط، وظلال واحدة.
2. **لا تحقق بصري آلي.** لم تُلتقط لقطات شاشة للوضعين الفاتح والداكن في هذه الجلسة؛ المراجعة كانت على مستوى الكود والتوكنز.
3. **`chart-*`** أصبحت معرّفة لكنها لم تُستخدم بعد في أي رسم بياني (ستستهلكها تقارير لوحة الإدارة لاحقًا).
4. **`max-w-app` (28rem)** يبقي واجهة المتجر عمودًا بعرض الجوال على الشاشات المكتبية — هذا قرار تصميم مؤجل إلى UI-2 ولم أغيّره هنا.
5. **`framer-motion`** ما زالت حزمة مثبّتة وغير مستخدمة؛ يمكن حذفها من `package.json` عند الطلب لتقليل زمن التثبيت (لا أثر لها على الحزمة الآن).
6. **`DirectionProvider` مضبوط على `rtl` صراحة** ليطابق `<html dir="rtl">`. أي تفعيل لـ LTR لاحقًا يحتاج تمرير الاتجاه من الـ root.
7. **الظلال في الوضع الداكن** تستخدم نفس قيم الفاتح؛ قد تبدو خفيفة على الخلفيات الداكنة. لم أغيّرها لتجنب ظلال ثقيلة (شرط الأداء).
8. **زر الإغلاق في dialog/sheet** أصبح `end-4` — في RTL يظهر يسارًا كما يجب، لكنه لم يُختبر بصريًا.

---

## 12. تأكيد عدم تغيير Business Logic

لم يُعدّل أي مما يلي:

- ✅ `src/lib/server-fns.js` (Server Functions) — بلا تغيير
- ✅ `src/lib/inventory.js` — منطق المخزون والتسعير بلا تغيير
- ✅ `src/lib/storeRules.js` — رسوم التوصيل والحد الأدنى بلا تغيير
- ✅ `base44/entities/*.jsonc` — لا تغيير في المخططات أو RLS
- ✅ `src/lib/cartContext.jsx`, `ordersContext.jsx`, `checkoutContext.jsx`, `favoritesContext.jsx` — بلا تغيير
- ✅ `src/lib/preferences.js` + `preferencesContext.jsx` — بلا تغيير (الثيم محفوظ)
- ✅ صلاحيات الإدارة (`requireAdmin`, `adminGate`) — بلا تغيير
- ✅ لا حذف لأي صفحة أو مسار أو مكوّن مستخدم

**التغييرات كلها بصرية/معمارية:** توكنز، مكونات مشتركة، خصائص منطقية، خطوط، إزالة مكتبة حركة، وتوحيد الحالات اللونية.

**شرط التوقف:** تم الالتزام به — لم تُبدأ إعادة تصميم المتجر أو لوحة الإدارة، ولم تُضف ميزات جديدة، ولم يُنتقل إلى UI-2.
