import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { getShopOpportunitySummary } from "@/lib/shopOpportunityAnalytics";
import { parseOpportunityTimeRange } from "@/lib/opportunityTimeRange";

/**
 * Missed-opportunity summary for a shop. Only the shop owner and admins
 * may access it.
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    const shopId = new URL(request.url).searchParams.get("shopId");
    if (!shopId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(shopId)) {
      return NextResponse.json({ error: "Valid shopId is required" }, { status: 400 });
    }
    const shop = await prisma.shop.findUnique({ where: { id: shopId }, select: { ownerId: true } });
    if (!shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    if (session.role !== "admin" && session.id !== shop.ownerId) {
      return NextResponse.json({ error: "You can only view your own shop's missed opportunities" }, { status: 403 });
    }
    const range = parseOpportunityTimeRange(new URL(request.url).searchParams);
    const summary = await getShopOpportunitySummary(shopId, range);
    return NextResponse.json({ summary });
  } catch (error) {
    console.error("Shop opportunities GET error:", error);
    return NextResponse.json({ error: "Failed to load missed opportunities" }, { status: 500 });
  }
}
