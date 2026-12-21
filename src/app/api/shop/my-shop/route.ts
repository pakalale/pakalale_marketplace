import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import { myShopData } from "@/lib/shopAnalytics";

/** The My shop hub's numbers for the signed-in owner's own shop. */
export async function GET(request: NextRequest) {
  try {
    const user = await getSessionUser(request);
    if (!user) return NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 });
    if (user.role !== "shop_owner" && user.role !== "admin") return NextResponse.json({ error: "Not allowed for this account", code: "FORBIDDEN" }, { status: 403 });
    const data = await myShopData(user.id);
    if (!data) return NextResponse.json({ error: "You don't have a shop yet", code: "NO_SHOP" }, { status: 404 });
    return NextResponse.json(data);
  } catch (error) {
    console.error("My shop error:", error);
    return NextResponse.json({ error: "Couldn't load your shop" }, { status: 500 });
  }
}
