import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import { shopPromotionList, stopPromotion } from "@/lib/shopPromotions";

/** GET /api/shop/promotions — list all promotions for the shop owner */
export async function GET(request: NextRequest) {
  try {
    const user = await getSessionUser(request);
    if (!user) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    if (user.role !== "shop_owner" && user.role !== "admin") return NextResponse.json({ error: "Only shops can view this" }, { status: 403 });
    const data = await shopPromotionList(user.id);
    if (!data) return NextResponse.json({ error: "Shop not set up" }, { status: 404 });
    return NextResponse.json(data);
  } catch (error) {
    console.error("Shop promotions GET error:", error);
    return NextResponse.json({ error: "Couldn't load promotions" }, { status: 500 });
  }
}

/** POST /api/shop/promotions { id } — stop a promotion early */
export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser(request);
    if (!user) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    if (user.role !== "shop_owner" && user.role !== "admin") return NextResponse.json({ error: "Only shops can stop promotions" }, { status: 403 });
    const { id } = await request.json();
    if (!id) return NextResponse.json({ error: "Promotion id required" }, { status: 400 });
    const result = await stopPromotion(user.id, id);
    if (!result) return NextResponse.json({ error: "Promotion not found" }, { status: 404 });
    if (result.alreadyStopped) return NextResponse.json({ error: "This promotion is already stopped" }, { status: 409 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Shop promotions POST stop error:", error);
    return NextResponse.json({ error: "Couldn't stop promotion" }, { status: 500 });
  }
}