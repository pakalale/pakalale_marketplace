import type { Metadata } from "next";
import { NotificationsView } from "@/components/talking/NotificationsView";

export const metadata: Metadata = { title: "Notifications · Pakalale" };

export default function NotificationsPage() {
  return <NotificationsView />;
}
