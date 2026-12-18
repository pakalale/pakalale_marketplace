import type { Metadata } from "next";
import { HowItWorksPage } from "@/components/info/InfoPages";

export const metadata: Metadata = { title: "How Pakalale works", description: "Order from shops at your market, collect when it suits you, and pay at the stall." };

export default function Page() {
  return <HowItWorksPage />;
}
