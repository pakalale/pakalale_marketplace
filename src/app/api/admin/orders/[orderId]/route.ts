import { NextResponse, type NextRequest } from "next/server";
import { logAdminAction, requireAdmin } from "@/lib/adminAuth";
import { AdminOrderError, adminCancelOrder } from "@/lib/adminOrders";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** { action: "cancel", reason } — cancel for a shop that can't be reached. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  const auth = await requireAdmin(request, "transactions:write");
  if (auth.response) return auth.response;
  const { orderId } = await params;
  if (!UUID.test(orderId)) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  const body = await request.json().catch(() => ({}));
  if (body?.action !== "cancel") return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const reason = typeof body.reason === "string" ? body.reason : "";
  if (reason.trim().length < 5) return NextResponse.json({ error: "Say why, so the buyer and shop know" }, { status: 400 });
  try {
    const done = await adminCancelOrder(orderId, reason);
    await logAdminAction({ admin: auth.admin, action: "order.cancel", targetType: "order", targetId: orderId, targetLabel: `${done.ref} at ${done.shop}`, details: { reason } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof AdminOrderError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Admin cancel order error:", error);
    return NextResponse.json({ error: "Could not cancel the order" }, { status: 500 });
  }
}
