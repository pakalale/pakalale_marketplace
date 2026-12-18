import { Suspense } from "react";
import { ShopProducts } from "@/components/shop/ShopProducts";

/** The shop's products (Phase 5b). */
export default function ShopProductsPage() {
  return (
    <Suspense>
      <ShopProducts />
    </Suspense>
  );
}
