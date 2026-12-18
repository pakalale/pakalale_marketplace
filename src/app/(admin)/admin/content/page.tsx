import type { Metadata } from "next";
import { ContentAdmin } from "@/components/admin/AdminInsights";

export const metadata: Metadata = { title: "Content pages · Admin · Pakalale" };

export default function Page() {
  return <ContentAdmin />;
}
