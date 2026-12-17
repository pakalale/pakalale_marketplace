import type { Metadata } from "next";
import { AdminDashboard } from "@/components/admin/AdminHome";

export const metadata: Metadata = { title: "Admin · Pakalale" };

export default function AdminHomePage() {
  return <AdminDashboard />;
}
