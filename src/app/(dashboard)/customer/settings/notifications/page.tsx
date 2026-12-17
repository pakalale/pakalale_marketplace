import type { Metadata } from "next";
import { NotificationSettings } from "@/components/account/AccountSettings";

export const metadata: Metadata = { title: "Notifications · Pakalale" };

export default function Page() {
  return <NotificationSettings />;
}
