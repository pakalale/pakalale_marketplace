import { ProductForm } from "@/components/shop/ProductForm";

/** Edit one of the shop's products (Phase 5b). */
export default async function EditProductPage({ params }: { params: Promise<{ productId: string }> }) {
  const { productId } = await params;
  return <ProductForm productId={productId} />;
}
