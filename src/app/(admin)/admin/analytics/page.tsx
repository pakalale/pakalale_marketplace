import type { Metadata } from "next";
import { AnalyticsAdmin } from "@/components/admin/AdminInsights";

export const metadata: Metadata = { title: "Analytics · Admin · Pakalale" };

export default function Page() {
  return <AnalyticsAdmin />;
}
