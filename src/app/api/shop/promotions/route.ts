import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import { shopPromotionList, stopPromotion, extendPromotion } from "@/lib/shopPromotions";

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

/** POST /api/shop/promotions { id, action?, days? } — stop or extend a promotion */
export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser(request);
    if (!user) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    if (user.role !== "shop_owner" && user.role !== "admin") return NextResponse.json({ error: "Only shops can manage promotions" }, { status: 403 });
    const body = await request.json();
    const { id, action, days } = body;
    if (!id) return NextResponse.json({ error: "Promotion id required" }, { status: 400 });
    if (action === "extend") {
      const result = await extendPromotion(user.id, id, typeof days === "number" ? days : 7);
      if (!result) return NextResponse.json({ error: "Promotion not found" }, { status: 404 });
      return NextResponse.json({ success: true, endsAt: result.endsAt });
    }
    const result = await stopPromotion(user.id, id);
    if (!result) return NextResponse.json({ error: "Promotion not found" }, { status: 404 });
    if (result.alreadyStopped) return NextResponse.json({ error: "This promotion is already stopped" }, { status: 409 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Shop promotions POST error:", error);
    return NextResponse.json({ error: "Couldn't manage promotion" }, { status: 500 });
  }
}