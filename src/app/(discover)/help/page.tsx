import type { Metadata } from "next";
import { Suspense } from "react";
import { HelpHome } from "@/components/info/HelpPages";

export const metadata: Metadata = { title: "Help · Pakalale" };

export default function Page() {
  return (
    <Suspense>
      <HelpHome />
    </Suspense>
  );
}
