import type { Metadata } from "next";
import { Suspense } from "react";
import { SearchView } from "@/components/discover/SearchView";

export const metadata: Metadata = { title: "Search · Pakalale" };

/** Search for everyone: recent and popular searches, categories, then results by tab. */
export default function SearchPage() {
  // SearchView reads the query and filters from the URL with useSearchParams.
  return (
    <Suspense>
      <SearchView />
    </Suspense>
  );
}
