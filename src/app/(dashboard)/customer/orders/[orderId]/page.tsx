import { redirect } from "next/navigation";

/**
 * One order's page arrives with My orders in Phase 3b; links to it (the
 * "Order placed" page, order notifications) land on the list until then.
 */
export default function OrderPage() {
  redirect("/customer/orders");
}
