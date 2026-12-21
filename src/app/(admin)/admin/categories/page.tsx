import type { Metadata } from "next";
import { CategoriesAdmin } from "@/components/admin/AdminCatalogue";

export const metadata: Metadata = { title: "Categories · Admin · Pakalale" };

export default function Page() {
  return <CategoriesAdmin />;
}
