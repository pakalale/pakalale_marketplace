import type { Metadata } from "next";
import { Suspense } from "react";
import { PromotionsView } from "@/components/discover/PromotionsView";

export const metadata: Metadata = { title: "Promotions · Pakalale" };

/** Promotions for everyone: the live admin banner, then every running promotion. */
export default function DealsPage() {
  return (
    <Suspense>
      <PromotionsView />
    </Suspense>
  );
}
