import type { Metadata } from "next";
import { PrivacySettings } from "@/components/account/AccountSettings";

export const metadata: Metadata = { title: "Privacy and security · Pakalale" };

export default function Page() {
  return <PrivacySettings />;
}
