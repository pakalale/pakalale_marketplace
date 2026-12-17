import { NextResponse, type NextRequest } from "next/server";
import { logAdminAction, requireAdmin } from "@/lib/adminAuth";
import { AdminOrderError, shopPhoneForOrder } from "@/lib/adminOrders";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Phone numbers stay hidden in admin until someone needs one; each look is written to the audit log. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  const auth = await requireAdmin(request, "transactions:read");
  if (auth.response) return auth.response;
  const { orderId } = await params;
  if (!UUID.test(orderId)) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  try {
    const { phone, shop } = await shopPhoneForOrder(orderId);
    await logAdminAction({ admin: auth.admin, action: "phone.reveal", targetType: "shop", targetId: shop.id, targetLabel: shop.name, details: { reason: "call about an order", orderId } });
    return NextResponse.json({ phone }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof AdminOrderError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Admin shop phone error:", error);
    return NextResponse.json({ error: "Could not get the number" }, { status: 500 });
  }
}
