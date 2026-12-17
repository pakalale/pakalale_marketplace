import type { Metadata } from "next";
import { PaymentSettings } from "@/components/shop/ShopSettings";

export const metadata: Metadata = { title: "Payments · Pakalale" };

export default function Page() {
  return <PaymentSettings />;
}
