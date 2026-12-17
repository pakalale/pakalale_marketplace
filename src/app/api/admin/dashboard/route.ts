import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { adminDashboard } from "@/lib/adminDashboard";

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request, "dashboard:read");
  if (auth.response) return auth.response;
  try {
    return NextResponse.json(await adminDashboard(), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Admin dashboard error:", error);
    return NextResponse.json({ error: "Could not load the dashboard" }, { status: 500 });
  }
}
