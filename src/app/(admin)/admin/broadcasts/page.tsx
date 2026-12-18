import type { Metadata } from "next";
import { BroadcastsAdmin } from "@/components/admin/AdminCatalogue";

export const metadata: Metadata = { title: "Broadcasts · Admin · Pakalale" };

export default function Page() {
  return <BroadcastsAdmin />;
}
