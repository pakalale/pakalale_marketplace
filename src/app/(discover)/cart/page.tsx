import type { Metadata } from "next";
import { CartView } from "@/components/buying/CartView";

export const metadata: Metadata = { title: "Cart · Pakalale" };

/** The cart for everyone: visitors fill it freely and sign in at checkout. */
export default function CartPage() {
  return <CartView />;
}
