import { NextRequest, NextResponse } from "next/server";
import { checkCart, readCartLines } from "@/lib/checkout";

/**
 * The cart as it can be bought now (B5): price, stock and options per line,
 * each shop's pickup details and the days the buyer can collect. Open to
 * visitors, whose cart lives in their browser too.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const lines = readCartLines(body?.lines);
    if (!lines) return NextResponse.json({ error: "Invalid cart", code: "INVALID_CART" }, { status: 400 });
    return NextResponse.json(await checkCart(lines));
  } catch (error) {
    console.error("Cart check error:", error);
    return NextResponse.json({ error: "Failed to check the cart" }, { status: 500 });
  }
}
