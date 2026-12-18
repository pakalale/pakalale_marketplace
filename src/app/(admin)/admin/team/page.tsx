import type { Metadata } from "next";
import { TeamAdmin } from "@/components/admin/AdminInsights";

export const metadata: Metadata = { title: "Team and roles · Admin · Pakalale" };

export default function Page() {
  return <TeamAdmin />;
}
