import type { Metadata } from "next";
import { CheckoutView } from "@/components/buying/CheckoutView";

export const metadata: Metadata = { title: "Checkout · Pakalale" };

export default function CheckoutPage() {
  return <CheckoutView />;
}
