import { NextRequest, NextResponse } from "next/server";
import { readOrderNotifications } from "@/lib/notifications";
import { getSessionUser } from "@/lib/session";
import { shopOrderDetail } from "@/lib/shopOrders";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One of the shop's orders. Steps change through PUT /api/orders. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  try {
    const user = await getSessionUser(request);
    if (!user) return NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 });
    if (user.role !== "shop_owner" && user.role !== "admin") return NextResponse.json({ error: "Only shops have orders here", code: "FORBIDDEN" }, { status: 403 });
    const { orderId } = await params;
    const found = UUID.test(orderId) ? await shopOrderDetail(user.id, orderId) : null;
    if (!found) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    return NextResponse.json({ ...found, unreadCount: await readOrderNotifications(user.id, orderId) });
  } catch (error) {
    console.error("Shop order GET error:", error);
    return NextResponse.json({ error: "Couldn't load the order" }, { status: 500 });
  }
}
