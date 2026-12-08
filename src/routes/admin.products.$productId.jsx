import { createFileRoute, notFound } from "@tanstack/react-router";
import { adminListProducts, adminListCategories } from "@/lib/server-fns";
import { ProductForm } from "@/components/admin/ProductForm";
import { PageHeader } from "@/components/admin/AdminUi";

export const Route = createFileRoute("/admin/products/$productId")({
  head: () => ({ meta: [{ title: "FRESH — تعديل المنتج" }] }),
  loader: async ({ params }) => {
    const [products, categories] = await Promise.all([
      adminListProducts(),
      adminListCategories(),
    ]);
    const product = products.find((p) => p.id === params.productId);
    if (!product) throw notFound();
    return { product, categories };
  },
  component: EditProductScreen,
});

function EditProductScreen() {
  const { product, categories } = Route.useLoaderData();
  return (
    <div>
      <PageHeader title="تعديل المنتج" subtitle={product.name} />
      <ProductForm product={product} categories={categories} />
    </div>
  );
}