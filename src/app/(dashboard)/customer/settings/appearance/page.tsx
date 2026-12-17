import type { Metadata } from "next";
import { AppearanceSettings } from "@/components/account/AccountSettings";

export const metadata: Metadata = { title: "Appearance · Pakalale" };

export default function Page() {
  return <AppearanceSettings />;
}
