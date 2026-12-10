import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { getAdminOpportunitySummary } from "@/lib/shopOpportunityAnalytics";
import { parseOpportunityTimeRange } from "@/lib/opportunityTimeRange";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdmin(request, "dashboard:read");
    if (auth.response) return auth.response;
    const range = parseOpportunityTimeRange(new URL(request.url).searchParams);
    const summary = await getAdminOpportunitySummary(range);
    return NextResponse.json({ summary });
  } catch (error) {
    console.error("Admin shop opportunities GET error:", error);
    return NextResponse.json({ error: "Failed to load missed opportunity analytics" }, { status: 500 });
  }
}
