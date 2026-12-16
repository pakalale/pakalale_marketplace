import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import { afterDecline } from "@/lib/shopOrders";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** After declining: { message?, soldOut? }. The decline itself is PUT /api/orders. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  try {
    const user = await getSessionUser(request);
    if (!user) return NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 });
    if (user.role !== "shop_owner" && user.role !== "admin") return NextResponse.json({ error: "Only shops can do this", code: "FORBIDDEN" }, { status: 403 });
    const { orderId } = await params;
    if (!UUID.test(orderId)) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    const body = (await request.json().catch(() => null)) as { message?: unknown; soldOut?: unknown } | null;
    const result = await afterDecline(user.id, orderId, {
      message: typeof body?.message === "string" ? body.message : null,
      soldOut: body?.soldOut === true,
    });
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json(result);
  } catch (error) {
    console.error("Shop order declined error:", error);
    return NextResponse.json({ error: "Couldn't send. Try again." }, { status: 500 });
  }
}
