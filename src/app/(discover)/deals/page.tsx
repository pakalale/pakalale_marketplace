import type { Metadata } from "next";
import { Suspense } from "react";
import { DealsView } from "@/components/discover/DealsView";

export const metadata: Metadata = { title: "Deals · Pakalale" };

/** Deals for everyone: the live admin banner, then every running promotion. */
export default function DealsPage() {
  return (
    <Suspense>
      <DealsView />
    </Suspense>
  );
}
