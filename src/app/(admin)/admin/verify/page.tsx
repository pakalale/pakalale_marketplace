import type { Metadata } from "next";
import { Suspense } from "react";
import { VerifyQueue } from "@/components/admin/AdminShops";

export const metadata: Metadata = { title: "Shops to verify · Admin · Pakalale" };

export default function Page() {
  return (
    <Suspense>
      <VerifyQueue />
    </Suspense>
  );
}
