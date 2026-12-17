import type { Metadata } from "next";
import { AccountHome } from "@/components/account/AccountSettings";

export const metadata: Metadata = { title: "Account · Pakalale" };

export default function AccountPage() {
  return <AccountHome />;
}
