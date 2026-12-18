import { NextRequest, NextResponse } from "next/server";
import { loadBuyerOrders } from "@/lib/buyerOrders";
import { expireUnconfirmed } from "@/lib/orderFlow";
import { getSessionUser } from "@/lib/session";

/** The signed-in buyer's orders for My orders, newest first. */
export async function GET(request: NextRequest) {
  const user = await getSessionUser(request);
  if (!user) return NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 });
  try {
    // Orders the shop never confirmed close here, so the list never shows a stale "Awaiting shop".
    await expireUnconfirmed({ customerId: user.id });
    return NextResponse.json({ orders: await loadBuyerOrders(user.id) });
  } catch (error) {
    console.error("Buyer orders error:", error);
    return NextResponse.json({ error: "Failed to load your orders" }, { status: 500 });
  }
}
