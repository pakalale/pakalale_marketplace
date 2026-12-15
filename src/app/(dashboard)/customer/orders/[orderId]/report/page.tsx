import type { Metadata } from "next";
import { ReportView } from "@/components/orders/ReportView";

export const metadata: Metadata = { title: "Report a problem · Pakalale" };

export default async function ReportPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  return <ReportView orderId={orderId} />;
}
