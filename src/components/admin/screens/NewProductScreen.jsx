import { getRouteApi } from "@tanstack/react-router";
import { ProductForm } from "@/components/admin/ProductForm";
import { PageHeader } from "@/components/admin/AdminUi";

const routeApi = getRouteApi("/admin/products/new");

export function NewProductScreen() {
  const { categories } = routeApi.useLoaderData();
  return (
    <div>
      <PageHeader title="منتج جديد" subtitle="أضف منتجاً إلى الكتالوج" />
      <ProductForm product={null} categories={categories} />
    </div>
  );
}
