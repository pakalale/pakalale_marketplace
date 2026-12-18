import type { Metadata } from "next";
import { MarketsView } from "@/components/discover/MarketsView";

export const metadata: Metadata = { title: "Markets · Pakalale" };

/** Every market, for everyone: nearest or busiest first, open now, and a map. */
export default function MarketsPage() {
  return <MarketsView />;
}
