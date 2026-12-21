import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import { SaleError, undoWalkIn } from "@/lib/salesBook";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Undo a walk-in sale in its first 10 minutes. Orders aren't undone here. */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ saleId: string }> }) {
  try {
    const user = await getSessionUser(request);
    if (!user) return NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 });
    if (user.role !== "shop_owner" && user.role !== "admin") return NextResponse.json({ error: "Not allowed for this account", code: "FORBIDDEN" }, { status: 403 });
    const { saleId } = await params;
    if (!UUID.test(saleId)) return NextResponse.json({ error: "Sale not found" }, { status: 404 });
    return NextResponse.json(await undoWalkIn(user.id, saleId));
  } catch (error) {
    if (error instanceof SaleError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    console.error("Walk-in undo error:", error);
    return NextResponse.json({ error: "Couldn't undo the sale" }, { status: 500 });
  }
}
