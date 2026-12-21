import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { verificationQueue, type VerifyFilter } from "@/lib/adminShopsView";

const FILTERS: VerifyFilter[] = ["waiting", "info", "approved", "rejected"];

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request, "shops:read");
  if (auth.response) return auth.response;
  const p = request.nextUrl.searchParams;
  const filter = FILTERS.find((f) => f === p.get("filter")) ?? "waiting";
  try {
    return NextResponse.json(await verificationQueue(filter, (p.get("q") ?? "").slice(0, 80)), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Verification queue error:", error);
    return NextResponse.json({ error: "Could not load the queue" }, { status: 500 });
  }
}
