import type { Metadata } from "next";
import { ProfileEdit } from "@/components/account/AccountSettings";

export const metadata: Metadata = { title: "Edit profile · Pakalale" };

export default function Page() {
  return <ProfileEdit />;
}
