import type { Metadata } from "next";
import { Suspense } from "react";
import { PlacedView } from "@/components/buying/PlacedView";

export const metadata: Metadata = { title: "Order placed · Pakalale" };

export default function PlacedPage() {
  // PlacedView reads the order ids from the URL with useSearchParams.
  return (
    <Suspense>
      <PlacedView />
    </Suspense>
  );
}
