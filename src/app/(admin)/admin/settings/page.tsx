import type { Metadata } from "next";
import { SettingsAdmin } from "@/components/admin/AdminInsights";

export const metadata: Metadata = { title: "Settings · Admin · Pakalale" };

export default function Page() {
  return <SettingsAdmin />;
}
