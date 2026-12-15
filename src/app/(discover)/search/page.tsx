import type { Metadata } from "next";
import { Suspense } from "react";
import Storefront from "@/components/landing/Storefront";

export const metadata: Metadata = { title: "Search · Pakalale" };

/**
 * Public product search. Until Phase 2b redesigns search, this is the old
 * product grid with its filters, which used to be the home page.
 */
export default function PublicSearchPage() {
  // Storefront reads its filters from the URL with useSearchParams.
  return (
    <Suspense>
      <Storefront />
    </Suspense>
  );
}
