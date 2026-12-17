import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { reportsList } from "@/lib/adminReports";

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request, "reports:read");
  if (auth.response) return auth.response;
  const status = request.nextUrl.searchParams.get("status") === "closed" ? "closed" : "open";
  try {
    return NextResponse.json(await reportsList(status), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Admin reports error:", error);
    return NextResponse.json({ error: "Could not load reports" }, { status: 500 });
  }
}
