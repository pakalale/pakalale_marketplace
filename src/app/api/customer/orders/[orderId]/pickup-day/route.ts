import { NextRequest, NextResponse } from "next/server";
import { UUID } from "@/lib/checkout";
import { PickupDayError, changePickupDay } from "@/lib/pickupDay";
import { getSessionUser } from "@/lib/session";

/** The buyer picks another day to collect, and the shop is told. */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  const user = await getSessionUser(request);
  if (!user) return NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 });
  const { orderId } = await params;
  const body = await request.json().catch(() => null);
  if (!UUID.test(orderId)) return NextResponse.json({ error: "Order not found", code: "NOT_FOUND" }, { status: 404 });
  if (typeof body?.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) return NextResponse.json({ error: "Choose a day.", code: "DAY_REQUIRED" }, { status: 400 });
  try {
    await changePickupDay(user.id, orderId, body.date);
    return NextResponse.json({ collectBy: body.date });
  } catch (error) {
    if (error instanceof PickupDayError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    console.error("Pickup day error:", error);
    return NextResponse.json({ error: "Couldn't change the day. Try again." }, { status: 500 });
  }
}
