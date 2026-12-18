import type { Metadata } from "next";
import { SellPage } from "@/components/info/InfoPages";

export const metadata: Metadata = { title: "Sell on Pakalale", description: "Open a free shop for your market stall. Buyers near you order, you get it ready, they collect and pay you." };

export default function Page() {
  return <SellPage />;
}
