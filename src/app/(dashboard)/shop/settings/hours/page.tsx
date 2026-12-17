import type { Metadata } from "next";
import { HoursSettings } from "@/components/shop/ShopSettings";

export const metadata: Metadata = { title: "Opening hours · Pakalale" };

export default function Page() {
  return <HoursSettings />;
}
