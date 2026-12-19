import { getRouteApi } from "@tanstack/react-router";
import { ProductForm } from "@/components/admin/ProductForm";
import { PageHeader } from "@/components/admin/AdminUi";

const routeApi = getRouteApi("/admin/products/$productId");

export function EditProductScreen() {
  const { product, categories } = routeApi.useLoaderData();
  return (
    <div>
      <PageHeader title="تعديل المنتج" subtitle={product.name} />
      <ProductForm product={product} categories={categories} />
    </div>
  );
}
