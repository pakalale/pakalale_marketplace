import type { Metadata } from "next";
import { Suspense } from "react";
import { SavedView } from "@/components/talking/SavedView";

export const metadata: Metadata = { title: "Saved · Pakalale" };

export default function SavedPage() {
  // SavedView keeps the open tab in ?tab= with useSearchParams.
  return (
    <Suspense>
      <SavedView />
    </Suspense>
  );
}
