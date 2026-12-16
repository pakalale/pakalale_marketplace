import type { Metadata } from "next";
import { OpenShop } from "@/components/shop/OpenShop";

export const metadata: Metadata = { title: "Open your shop" };

export default function OpenShopPage() {
  return <OpenShop />;
}
