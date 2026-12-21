import type { Metadata } from "next";
import { NotificationsView } from "@/components/talking/NotificationsView";

export const metadata: Metadata = { title: "Notifications · Pakalale" };

export default function ShopNotificationsPage() {
  return <NotificationsView scope="shop" />;
}
