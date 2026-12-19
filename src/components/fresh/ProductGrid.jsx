import { ProductCard } from "@/components/fresh/ProductCard";
import { cn } from "@/lib/utils";

// Responsive product grid: 2 columns on phones, 3 on tablets, 4 on desktop.
export function ProductGrid({ products, className, eagerCount = 0 }) {
  return (
    <div
      className={cn(
        "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-4",
        className
      )}
    >
      {products.map((product, idx) => (
        <ProductCard key={product.id} product={product} eager={idx < eagerCount} />
      ))}
    </div>
  );
}