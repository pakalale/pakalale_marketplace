import type { Metadata } from "next";
import { ShopAdminView } from "@/components/admin/AdminShops";

export const metadata: Metadata = { title: "Shop · Admin · Pakalale" };

export default async function Page({ params }: { params: Promise<{ shopId: string }> }) {
  const { shopId } = await params;
  return <ShopAdminView shopId={shopId} />;
}
