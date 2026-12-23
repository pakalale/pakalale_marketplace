import type { Metadata } from "next";
import { ShopsView } from "@/components/discover/ShopsView";

export const metadata: Metadata = { title: "Shops · Pakalale" };

/** Every shop, for everyone; signed-in customers see the ones they follow first. */
export default function ShopsPage() {
  return <ShopsView />;
}
