import type { Metadata } from "next";
import { PasswordChange } from "@/components/account/AccountSettings";

export const metadata: Metadata = { title: "Password · Pakalale" };

export default function Page() {
  return <PasswordChange />;
}
