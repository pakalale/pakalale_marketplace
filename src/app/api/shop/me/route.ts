import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import { ownShop } from "@/lib/shopHome";

/** The signed-in owner's shop, for the frame: name, logo, market. */
export async function GET(request: NextRequest) {
  try {
    const user = await getSessionUser(request);
    if (!user) return NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 });
    const shop = await ownShop(user.id);
    if (!shop) return NextResponse.json({ shop: null });
    return NextResponse.json({
      shop: { id: shop.id, name: shop.name, logo: shop.profileImageUrl, verified: shop.status === "Verified", status: shop.status.toLowerCase(), marketName: shop.location?.name ?? null },
    });
  } catch (error) {
    console.error("Shop me error:", error);
    return NextResponse.json({ error: "Couldn't load your shop" }, { status: 500 });
  }
}
