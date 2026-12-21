import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminOrders } from "@/components/admin/AdminHome";

export const metadata: Metadata = { title: "Orders · Admin · Pakalale" };

export default function AdminOrdersPage() {
  return (
    <Suspense>
      <AdminOrders />
    </Suspense>
  );
}
