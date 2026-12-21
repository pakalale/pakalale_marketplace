import { Suspense } from "react";
import { ShopOrders } from "@/components/shop/ShopOrders";

/** The shop's orders (Phase 5c). */
export default function ShopOrdersPage() {
  return (
    <Suspense>
      <ShopOrders />
    </Suspense>
  );
}
