import type { Metadata } from "next";
import { ReceiptView } from "@/components/orders/ReceiptView";

export const metadata: Metadata = { title: "Receipt · Pakalale" };

export default async function ReceiptPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  return <ReceiptView orderId={orderId} />;
}
