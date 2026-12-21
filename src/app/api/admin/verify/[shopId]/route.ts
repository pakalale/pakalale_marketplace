import { NextResponse, type NextRequest } from "next/server";
import { logAdminAction, requireAdmin } from "@/lib/adminAuth";
import { verificationReview } from "@/lib/adminShopsView";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Opening a shop's papers is written to the audit log, as the review screen says. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ shopId: string }> }) {
  const auth = await requireAdmin(request, "shops:read");
  if (auth.response) return auth.response;
  const { shopId } = await params;
  if (!UUID.test(shopId)) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
  try {
    const review = await verificationReview(shopId);
    if (!review) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    const openedAt = new Date().toISOString();
    if (review.photos.some((p) => p.url)) await logAdminAction({ admin: auth.admin, action: "papers.open", targetType: "shop", targetId: shopId, targetLabel: review.name });
    return NextResponse.json({ ...review, openedAt }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Verification review error:", error);
    return NextResponse.json({ error: "Could not load this shop" }, { status: 500 });
  }
}
