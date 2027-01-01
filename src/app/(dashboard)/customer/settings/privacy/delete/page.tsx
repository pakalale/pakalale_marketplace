import type { Metadata } from "next";
import { DeleteAccount } from "@/components/account/DeleteAccount";

export const metadata: Metadata = { title: "Delete my account · Pakalale" };

export default function Page() {
  return <DeleteAccount />;
}
