import type { Metadata } from "next";
import { VerifyReview } from "@/components/admin/AdminShops";

export const metadata: Metadata = { title: "Review a shop · Admin · Pakalale" };

export default async function Page({ params }: { params: Promise<{ shopId: string }> }) {
  const { shopId } = await params;
  return <VerifyReview shopId={shopId} />;
}
