// Local lightweight studio SVG product illustrations in /public/products/*.svg
const prodImg = (id) => `/products/${id}.svg`;

export const CATEGORIES = [
  { id: "fruits", name: "فواكه", emoji: "🍎" },
  { id: "vegetables", name: "خضروات", emoji: "🥕" },
  { id: "greens", name: "ورقيات", emoji: "🥬" },
];

// unit: kg (step 0.5) | piece | bundle | box (step 1)
export const PRODUCTS = [
  { id: "apple", name: "تفاح أحمر", categoryId: "fruits", image: prodImg("apple"), unit: "kg", unitLabel: "الكيلو", step: 0.5, priceHalalas: 895, available: true, tags: ["featured", "popular"], description: "تفاح أحمر طازج، مقرمش وحلو المذاق. مثالي للوجبات الخفيفة والسلطات." },
  { id: "banana", name: "موز", categoryId: "fruits", image: prodImg("banana"), unit: "kg", unitLabel: "الكيلو", step: 0.5, priceHalalas: 650, available: true, tags: ["popular"], description: "موز ناضج بطعم حلو، غني بالبوتاسيوم. يصلح للعصائر والحلويات." },
  { id: "orange", name: "برتقال", categoryId: "fruits", image: prodImg("orange"), unit: "kg", unitLabel: "الكيلو", step: 0.5, priceHalalas: 725, available: true, tags: ["seasonal", "featured"], description: "برتقال أبو سرة غني بفيتامين سي، حلو وعصير. موسمي الآن." },
  { id: "strawberry", name: "فراولة", categoryId: "fruits", image: prodImg("strawberry"), unit: "box", unitLabel: "الصندوق", step: 1, priceHalalas: 1200, available: true, tags: ["featured"], description: "فراولة طازجة حمراء، حبة بحبة. صندوق 500 غرام." },
  { id: "grapes", name: "عنب أخضر", categoryId: "fruits", image: prodImg("grapes"), unit: "kg", unitLabel: "الكيلو", step: 0.5, priceHalalas: 1150, available: true, tags: [], description: "عنب أخضر بدون بذور، حلو ومنعش." },
  { id: "tomato", name: "طماطم", categoryId: "vegetables", image: prodImg("tomato"), unit: "kg", unitLabel: "الكيلو", step: 0.5, priceHalalas: 475, available: true, tags: ["popular"], description: "طماطم حمراء ناضجة، مثالية للسلطات والطبخ." },
  { id: "potato", name: "بطاطس", categoryId: "vegetables", image: prodImg("potato"), unit: "kg", unitLabel: "الكيلو", step: 0.5, priceHalalas: 390, available: true, tags: ["popular"], description: "بطاطس محلية طازجة، مناسبة للقلي والطبخ." },
  { id: "cucumber", name: "خيار", categoryId: "vegetables", image: prodImg("cucumber"), unit: "kg", unitLabel: "الكيلو", step: 0.5, priceHalalas: 425, available: true, tags: [], description: "خيار طازج مقرمش، مثالي للسلطات." },
  { id: "carrot", name: "جزر", categoryId: "vegetables", image: prodImg("carrot"), unit: "kg", unitLabel: "الكيلو", step: 0.5, priceHalalas: 520, available: true, tags: [], description: "جزر برتقالي حلو، غني ببيتا كاروتين." },
  { id: "pepper", name: "فلفل أخضر", categoryId: "vegetables", image: prodImg("pepper"), unit: "kg", unitLabel: "الكيلو", step: 0.5, priceHalalas: 900, available: true, tags: ["seasonal"], description: "فلفل أخضر حار، يضيف نكهة لأطباقك. موسمي." },
  { id: "lettuce", name: "خس روماني", categoryId: "greens", image: prodImg("lettuce"), unit: "piece", unitLabel: "الحبة", step: 1, priceHalalas: 550, available: true, tags: ["featured"], description: "خس روماني طازج وقرمشي، أساسي للسلطات." },
  { id: "spinach", name: "سبانخ", categoryId: "greens", image: prodImg("spinach"), unit: "bundle", unitLabel: "الحزمة", step: 1, priceHalalas: 600, available: true, tags: [], description: "سبانخ طازج مغذٍ، غني بالحديد. حزمة 250 غرام." },
  { id: "mint", name: "نعناع", categoryId: "greens", image: prodImg("mint"), unit: "bundle", unitLabel: "الحزمة", step: 1, priceHalalas: 350, available: true, tags: ["popular"], description: "نعناع طازج عطري، يصلح للشاي والسلطات." },
  { id: "parsley", name: "بقدونس", categoryId: "greens", image: prodImg("parsley"), unit: "bundle", unitLabel: "الحزمة", step: 1, priceHalalas: 275, available: true, tags: [], description: "بقدونس طازج مفروم ناعماً يضيف نكهة مميزة." },
];

// Promo banner uses bundled local WebP asset in PromoBanner.jsx (no external Base44 CDN).
export const PROMO_IMAGE = "";

export const DEMO_ADDRESSES = [
  { id: "addr1", label: "المنزل", details: "حي النخيل، شارع الملك فهد، مبنى ١٢", city: "الرياض" },
  { id: "addr2", label: "العمل", details: "حي العليا، طريق الملك عبدالله، برج ٧", city: "الرياض" },
];

// Demo order history — clearly demonstration data, not real server orders.
export const DEMO_ORDERS = [
  {
    id: "FRESH-1042",
    date: "2026-10-10",
    status: "delivered",
    totalHalalas: 8420,
    items: [
      { productId: "apple", name: "تفاح أحمر", quantity: 2, lineTotalHalalas: 1790 },
      { productId: "tomato", name: "طماطم", quantity: 1, lineTotalHalalas: 475 },
      { productId: "lettuce", name: "خس روماني", quantity: 2, lineTotalHalalas: 1100 },
    ],
    timeline: [
      { status: "placed", label: "تم الطلب", done: true },
      { status: "confirmed", label: "تأكيد الطلب", done: true },
      { status: "preparing", label: "قيد التجهيز", done: true },
      { status: "out_for_delivery", label: "خرج للتوصيل", done: true },
      { status: "delivered", label: "تم التوصيل", done: true },
    ],
  },
  {
    id: "FRESH-1031",
    date: "2026-10-03",
    status: "out_for_delivery",
    totalHalalas: 5300,
    items: [
      { productId: "banana", name: "موز", quantity: 2, lineTotalHalalas: 1300 },
      { productId: "cucumber", name: "خيار", quantity: 1, lineTotalHalalas: 425 },
    ],
    timeline: [
      { status: "placed", label: "تم الطلب", done: true },
      { status: "confirmed", label: "تأكيد الطلب", done: true },
      { status: "preparing", label: "قيد التجهيز", done: true },
      { status: "out_for_delivery", label: "خرج للتوصيل", done: true },
      { status: "delivered", label: "تم التوصيل", done: false },
    ],
  },
];

export const PAYMENT_METHODS = [
  { id: "cash", name: "الدفع عند الاستلام", description: "نقداً أو بالبطاقة عند وصول الطلب", icon: "cash" },
  { id: "card", name: "بطاقة مدى / ائتمانية", description: "ادفع إلكترونياً (وضع تجريبي)", icon: "card" },
  { id: "applepay", name: "Apple Pay", description: "دفع سريع وآمن (وضع تجريبي)", icon: "wallet" },
];

export function getProduct(id) {
  return PRODUCTS.find((p) => p.id === id);
}

export function productsByCategory(categoryId) {
  return PRODUCTS.filter((p) => p.categoryId === categoryId);
}