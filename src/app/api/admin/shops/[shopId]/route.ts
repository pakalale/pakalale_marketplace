import { NextResponse, type NextRequest } from "next/server";
import { logAdminAction, requireAdmin } from "@/lib/adminAuth";
import { shopAdmin } from "@/lib/adminShopsView";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest, { params }: { params: Promise<{ shopId: string }> }) {
  const auth = await requireAdmin(request, "shops:read");
  if (auth.response) return auth.response;
  const { shopId } = await params;
  if (!UUID.test(shopId)) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
  try {
    const shop = await shopAdmin(shopId);
    if (!shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    return NextResponse.json(shop, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Admin shop error:", error);
    return NextResponse.json({ error: "Could not load this shop" }, { status: 500 });
  }
}

/** A note for the team (only admins see it), kept in the audit log. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ shopId: string }> }) {
  const auth = await requireAdmin(request, "shops:write");
  if (auth.response) return auth.response;
  const { shopId } = await params;
  if (!UUID.test(shopId)) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
  const { note } = await request.json().catch(() => ({}));
  const text = typeof note === "string" ? note.trim() : "";
  if (text.length < 3) return NextResponse.json({ error: "Write the note first" }, { status: 400 });
  if (text.length > 1000) return NextResponse.json({ error: "Keep it under 1,000 letters" }, { status: 400 });
  const shop = await shopAdmin(shopId);
  if (!shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
  await logAdminAction({ admin: auth.admin, action: "shop.note", targetType: "shop", targetId: shopId, targetLabel: shop.name, details: { note: text } });
  return NextResponse.json(await shopAdmin(shopId));
}
