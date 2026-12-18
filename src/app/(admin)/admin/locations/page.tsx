import type { Metadata } from "next";
import { MarketsAdmin } from "@/components/admin/AdminCatalogue";

export const metadata: Metadata = { title: "Markets · Admin · Pakalale" };

export default function Page() {
  return <MarketsAdmin />;
}
