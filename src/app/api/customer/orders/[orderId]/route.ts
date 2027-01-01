import { NextRequest, NextResponse } from "next/server";
import { loadBuyerOrders } from "@/lib/buyerOrders";
import { UUID } from "@/lib/checkout";
import { readOrderNotifications } from "@/lib/notifications";
import { expireUnconfirmed } from "@/lib/orderFlow";
import { getSessionUser } from "@/lib/session";

/** One of the signed-in buyer's orders, for the order page. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  const user = await getSessionUser(request);
  if (!user) return NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 });
  const { orderId } = await params;
  if (!UUID.test(orderId)) return NextResponse.json({ error: "Order not found", code: "NOT_FOUND" }, { status: 404 });
  try {
    await expireUnconfirmed({ id: orderId, customerId: user.id });
    const [order] = await loadBuyerOrders(user.id, { ids: [orderId] });
    // Someone else's order reads as missing, so ids can't be probed.
    if (!order) return NextResponse.json({ error: "Order not found", code: "NOT_FOUND" }, { status: 404 });
    return NextResponse.json({ order, unreadCount: await readOrderNotifications(user.id, orderId) });
  } catch (error) {
    console.error("Buyer order error:", error);
    return NextResponse.json({ error: "Failed to load the order" }, { status: 500 });
  }
}
