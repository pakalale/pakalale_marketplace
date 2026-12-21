import type { Metadata } from "next";
import { ShopSettingsHome } from "@/components/shop/ShopSettings";

export const metadata: Metadata = { title: "Shop settings · Pakalale" };

export default function ShopSettingsPage() {
  return <ShopSettingsHome />;
}
