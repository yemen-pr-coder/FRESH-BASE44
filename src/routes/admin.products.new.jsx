import { createFileRoute } from "@tanstack/react-router";
import { adminListCategories } from "@/lib/server-fns";
import { ProductForm } from "@/components/admin/ProductForm";
import { PageHeader } from "@/components/admin/AdminUi";

export const Route = createFileRoute("/admin/products/new")({
  head: () => ({ meta: [{ title: "FRESH — منتج جديد" }] }),
  loader: async () => ({ categories: await adminListCategories() }),
  component: NewProductScreen,
});

function NewProductScreen() {
  const { categories } = Route.useLoaderData();
  return (
    <div>
      <PageHeader title="منتج جديد" subtitle="أضف منتجاً إلى الكتالوج" />
      <ProductForm product={null} categories={categories} />
    </div>
  );
}