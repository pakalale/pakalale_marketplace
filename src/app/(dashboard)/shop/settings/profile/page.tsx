import type { Metadata } from "next";
import { ShopProfileSettings } from "@/components/shop/ShopSettings";

export const metadata: Metadata = { title: "Shop profile · Pakalale" };

export default function Page() {
  return <ShopProfileSettings />;
}
