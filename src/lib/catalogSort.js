// Pure catalog helpers shared by the product listing, search and favorites
// screens. Presentation only: they reorder and filter the products the loader
// already returned, and never change a price, a stock value or a store rule.

export const SORT_OPTIONS = [
  { value: "relevance", label: "الأكثر صلة" },
  { value: "price_asc", label: "السعر: الأقل" },
  { value: "price_desc", label: "السعر: الأعلى" },
  { value: "name", label: "الاسم" },
];

/** Return a new array ordered by the selected sort key. */
export function sortProducts(products, sortKey = "relevance") {
  const list = [...(products || [])];
  switch (sortKey) {
    case "price_asc":
      return list.sort((a, b) => a.priceHalalas - b.priceHalalas);
    case "price_desc":
      return list.sort((a, b) => b.priceHalalas - a.priceHalalas);
    case "name":
      return list.sort((a, b) => String(a.name).localeCompare(String(b.name), "ar"));
    default:
      return list;
  }
}

/** Filter by availability, category and a free-text query (name/EN name/description). */
export function filterProducts(products, { inStockOnly = false, categoryId, query } = {}) {
  const q = (query || "").trim().toLowerCase();
  return (products || []).filter((p) => {
    if (inStockOnly && !(p.stock > 0)) return false;
    if (categoryId && p.categoryId !== categoryId) return false;
    if (q) {
      const haystack = [p.name, p.nameEn, p.description].filter(Boolean).join(" ").toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}