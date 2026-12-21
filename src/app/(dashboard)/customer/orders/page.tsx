import type { Metadata } from "next";
import { Suspense } from "react";
import { OrdersView } from "@/components/orders/OrdersView";

export const metadata: Metadata = { title: "Orders · Pakalale" };

export default function OrdersPage() {
  // OrdersView keeps the open tab in ?tab= with useSearchParams.
  return (
    <Suspense>
      <OrdersView />
    </Suspense>
  );
}
