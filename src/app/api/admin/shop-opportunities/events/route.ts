import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { getSuspendedOpportunityEvents } from "@/lib/shopOpportunityAnalytics";
import { parseOpportunityTimeRange } from "@/lib/opportunityTimeRange";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdmin(request, "shops:read");
    if (auth.response) return auth.response;
    const range = parseOpportunityTimeRange(new URL(request.url).searchParams);
    const result = await getSuspendedOpportunityEvents(range);
    return NextResponse.json(result);
  } catch (error) {
    console.error("Admin suspended-shop events GET error:", error);
    return NextResponse.json({ error: "Failed to load suspended-shop activity records" }, { status: 500 });
  }
}
