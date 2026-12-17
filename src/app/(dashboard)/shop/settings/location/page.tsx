import type { Metadata } from "next";
import { LocationSettings } from "@/components/shop/ShopSettings";

export const metadata: Metadata = { title: "Location · Pakalale" };

export default function Page() {
  return <LocationSettings />;
}
