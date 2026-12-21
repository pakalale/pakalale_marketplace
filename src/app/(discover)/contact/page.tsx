import type { Metadata } from "next";
import { ContactView } from "@/components/info/HelpPages";

export const metadata: Metadata = { title: "Contact us · Pakalale" };

export default function Page() {
  return <ContactView />;
}
