import { NextResponse, type NextRequest } from "next/server";
import { logAdminAction, requireAdmin } from "@/lib/adminAuth";
import { shopPhone } from "@/lib/adminShopsView";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The full number, once asked for; each look is written to the audit log. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ shopId: string }> }) {
  const auth = await requireAdmin(request, "shops:read");
  if (auth.response) return auth.response;
  const { shopId } = await params;
  if (!UUID.test(shopId)) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
  const found = await shopPhone(shopId);
  if (!found) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
  if (!found.phone) return NextResponse.json({ error: "No number saved" }, { status: 404 });
  await logAdminAction({ admin: auth.admin, action: "phone.reveal", targetType: "shop", targetId: shopId, targetLabel: found.name });
  return NextResponse.json({ phone: found.phone }, { headers: { "Cache-Control": "private, no-store" } });
}
