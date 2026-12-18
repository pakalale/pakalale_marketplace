import type { Metadata } from "next";
import { Suspense } from "react";
import { ShopsAdminList } from "@/components/admin/AdminShops";

export const metadata: Metadata = { title: "Shops · Admin · Pakalale" };

export default function Page() {
  return (
    <Suspense>
      <ShopsAdminList />
    </Suspense>
  );
}
