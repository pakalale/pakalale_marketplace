import type { Metadata } from "next";
import { BannersAdmin } from "@/components/admin/AdminCatalogue";

export const metadata: Metadata = { title: "Deals and banners · Admin · Pakalale" };

export default function Page() {
  return <BannersAdmin />;
}
