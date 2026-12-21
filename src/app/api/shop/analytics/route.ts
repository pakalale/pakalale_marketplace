import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import { RANGES, shopAnalytics, type Range } from "@/lib/shopAnalytics";

/** The owner's analytics for the last 7, 30 or 90 days (`?days=`). */
export async function GET(request: NextRequest) {
  try {
    const user = await getSessionUser(request);
    if (!user) return NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 });
    if (user.role !== "shop_owner" && user.role !== "admin") return NextResponse.json({ error: "Not allowed for this account", code: "FORBIDDEN" }, { status: 403 });
    const days = Number(request.nextUrl.searchParams.get("days") ?? 7);
    if (!RANGES.includes(days as Range)) return NextResponse.json({ error: "days must be 7, 30 or 90" }, { status: 400 });
    const data = await shopAnalytics(user.id, days as Range);
    if (!data) return NextResponse.json({ error: "You don't have a shop yet", code: "NO_SHOP" }, { status: 404 });
    return NextResponse.json(data);
  } catch (error) {
    console.error("Shop analytics error:", error);
    return NextResponse.json({ error: "Couldn't load your analytics" }, { status: 500 });
  }
}
