import type { Metadata } from "next";
import { Suspense } from "react";
import { OrderView } from "@/components/orders/OrderView";

export const metadata: Metadata = { title: "Order · Pakalale" };

export default async function OrderPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  // OrderView reads ?review=1 (Rate on the list) with useSearchParams.
  return (
    <Suspense>
      <OrderView orderId={orderId} />
    </Suspense>
  );
}
