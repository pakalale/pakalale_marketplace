import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import { shopOrderList } from "@/lib/shopOrders";

/** The shop's orders, newest first, with the reply limit in minutes. */
export async function GET(request: NextRequest) {
  try {
    const user = await getSessionUser(request);
    if (!user) return NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 });
    if (user.role !== "shop_owner" && user.role !== "admin") return NextResponse.json({ error: "Only shops have orders here", code: "FORBIDDEN" }, { status: 403 });
    const list = await shopOrderList(user.id);
    if (!list) return NextResponse.json({ error: "Set up your shop first", code: "NO_SHOP" }, { status: 404 });
    return NextResponse.json(list);
  } catch (error) {
    console.error("Shop orders GET error:", error);
    return NextResponse.json({ error: "Couldn't load your orders" }, { status: 500 });
  }
}
