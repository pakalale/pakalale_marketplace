import type { Metadata } from "next";
import { Suspense } from "react";
import { PeopleAdmin } from "@/components/admin/AdminShops";

export const metadata: Metadata = { title: "Users · Admin · Pakalale" };

export default function Page() {
  return (
    <Suspense>
      <PeopleAdmin />
    </Suspense>
  );
}
