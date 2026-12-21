import { ShopOrderView } from "@/components/shop/ShopOrderView";

/** One order: confirm or decline, mark it ready, hand it over (Phase 5c). */
export default async function ShopOrderPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  return <ShopOrderView orderId={orderId} />;
}
