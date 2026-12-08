// DEMONSTRATION DATA ONLY.
// All products, prices, addresses, and orders here are sample data for the
// local demo experience. They are NOT live inventory, live prices, or real
// orders. A future Django REST Framework backend will replace this source.
//
// Product images are a mix of verified Unsplash stock photos and AI-generated
// studio images hosted on the platform media CDN. Both are reliable permanent
// URLs. The shared <Image> component falls back to a branded placeholder if any
// URL ever fails to load.

// Verified Unsplash stock photos (checked to resolve with HTTP 200).
const unsplash = (id) =>
  `https://images.unsplash.com/photo-${id}?w=600&q=80&auto=format&fit=crop`;

// AI-generated studio product photos on the platform media CDN (permanent).
const G = "https://media.base44.com/images/public/6ad157d414d8b3e449a90ea2";
const gen = (file) => `${G}/${file}`;

export const CATEGORIES = [
  { id: "fruits", name: "فواكه", emoji: "🍎" },
  { id: "vegetables", name: "خضروات", emoji: "🥕" },
  { id: "greens", name: "ورقيات", emoji: "🥬" },
];

// unit: kg (step 0.5) | piece | bundle | box (step 1)
export const PRODUCTS = [
  { id: "apple", name: "تفاح أحمر", categoryId: "fruits", image: gen("40375fede_generated_image.png"), unit: "kg", unitLabel: "الكيلو", step: 0.5, priceHalalas: 895, available: true, tags: ["featured", "popular"], description: "تفاح أحمر طازج، مقرمش وحلو المذاق. مثالي للوجبات الخفيفة والسلطات." },
  { id: "banana", name: "موز", categoryId: "fruits", image: unsplash("1571771894821-ce9b6c11b08e"), unit: "kg", unitLabel: "الكيلو", step: 0.5, priceHalalas: 650, available: true, tags: ["popular"], description: "موز ناضج بطعم حلو، غني بالبوتاسيوم. يصلح للعصائر والحلويات." },
  { id: "orange", name: "برتقال", categoryId: "fruits", image: unsplash("1611080626919-7cf5a9dbab5b"), unit: "kg", unitLabel: "الكيلو", step: 0.5, priceHalalas: 725, available: true, tags: ["seasonal", "featured"], description: "برتقال أبو سرة غني بفيتامين سي، حلو وعصير. موسمي الآن." },
  { id: "strawberry", name: "فراولة", categoryId: "fruits", image: gen("60eb318af_generated_image.png"), unit: "box", unitLabel: "الصندوق", step: 1, priceHalalas: 1200, available: true, tags: ["featured"], description: "فراولة طازجة حمراء، حبة بحبة. صندوق 500 غرام." },
  { id: "grapes", name: "عنب أخضر", categoryId: "fruits", image: gen("e78eb0014_generated_image.png"), unit: "kg", unitLabel: "الكيلو", step: 0.5, priceHalalas: 1150, available: true, tags: [], description: "عنب أخضر بدون بذور، حلو ومنعش." },
  { id: "tomato", name: "طماطم", categoryId: "vegetables", image: gen("cb43e864e_generated_image.png"), unit: "kg", unitLabel: "الكيلو", step: 0.5, priceHalalas: 475, available: true, tags: ["popular"], description: "طماطم حمراء ناضجة، مثالية للسلطات والطبخ." },
  { id: "potato", name: "بطاطس", categoryId: "vegetables", image: unsplash("1518977676601-b53f82aba655"), unit: "kg", unitLabel: "الكيلو", step: 0.5, priceHalalas: 390, available: true, tags: ["popular"], description: "بطاطس محلية طازجة، مناسبة للقلي والطبخ." },
  { id: "cucumber", name: "خيار", categoryId: "vegetables", image: gen("fbba468da_generated_image.png"), unit: "kg", unitLabel: "الكيلو", step: 0.5, priceHalalas: 425, available: true, tags: [], description: "خيار طازج مقرمش، مثالي للسلطات." },
  { id: "carrot", name: "جزر", categoryId: "vegetables", image: gen("ebf5f7c07_generated_image.png"), unit: "kg", unitLabel: "الكيلو", step: 0.5, priceHalalas: 520, available: true, tags: [], description: "جزر برتقالي حلو، غني ببيتا كاروتين." },
  { id: "pepper", name: "فلفل أخضر", categoryId: "vegetables", image: gen("604de0231_generated_image.png"), unit: "kg", unitLabel: "الكيلو", step: 0.5, priceHalalas: 900, available: true, tags: ["seasonal"], description: "فلفل أخضر حار، يضيف نكهة لأطباقك. موسمي." },
  { id: "lettuce", name: "خس روماني", categoryId: "greens", image: gen("a223dc927_generated_image.png"), unit: "piece", unitLabel: "الحبة", step: 1, priceHalalas: 550, available: true, tags: ["featured"], description: "خس روماني طازج وقرمشي، أساسي للسلطات." },
  { id: "spinach", name: "سبانخ", categoryId: "greens", image: gen("0ae769acf_generated_image.png"), unit: "bundle", unitLabel: "الحزمة", step: 1, priceHalalas: 600, available: true, tags: [], description: "سبانخ طازج مغذٍ، غني بالحديد. حزمة 250 غرام." },
  { id: "mint", name: "نعناع", categoryId: "greens", image: gen("632934ef8_generated_image.png"), unit: "bundle", unitLabel: "الحزمة", step: 1, priceHalalas: 350, available: true, tags: ["popular"], description: "نعناع طازج عطري، يصلح للشاي والسلطات." },
  { id: "parsley", name: "بقدونس", categoryId: "greens", image: gen("84e75a090_generated_image.png"), unit: "bundle", unitLabel: "الحزمة", step: 1, priceHalalas: 275, available: true, tags: [], description: "بقدونس طازج مفروم ناعماً يضيف نكهة مميزة." },
];

// Promo banner image (AI-generated leafy greens assortment).
export const PROMO_IMAGE = gen("1565ef2ab_generated_image.png");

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