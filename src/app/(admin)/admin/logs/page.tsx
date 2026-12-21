import type { Metadata } from "next";
import { AuditAdmin } from "@/components/admin/AdminInsights";

export const metadata: Metadata = { title: "Audit log · Admin · Pakalale" };

export default function Page() {
  return <AuditAdmin />;
}
