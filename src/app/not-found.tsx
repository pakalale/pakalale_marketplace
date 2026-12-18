import type { Metadata } from "next";
import { NotFoundView } from "@/components/system/SystemStates";

export const metadata: Metadata = { title: "Page not found · Pakalale", robots: { index: false } };

export default function NotFound() {
  return <NotFoundView />;
}
