import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminReports } from "@/components/admin/AdminReports";

export const metadata: Metadata = { title: "Reports · Admin · Pakalale" };

export default function Page() {
  return (
    <Suspense>
      <AdminReports />
    </Suspense>
  );
}
