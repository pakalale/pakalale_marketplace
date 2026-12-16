import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { ownShop, setupSteps } from "@/lib/shopHome";

/** The Finish setting up checklist for the owner's shop. */
export async function GET(request: NextRequest) {
  try {
    const user = await getSessionUser(request);
    if (!user) return NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 });
    if (user.role !== "shop_owner" && user.role !== "admin") return NextResponse.json({ error: "Not allowed for this account", code: "FORBIDDEN" }, { status: 403 });
    const shop = await ownShop(user.id);
    if (!shop) return NextResponse.json({ error: "You don't have a shop yet", code: "NO_SHOP" }, { status: 404 });
    const steps = await setupSteps(shop, await prisma.product.count({ where: { shopId: shop.id } }));
    return NextResponse.json({ firstName: shop.owner.firstName, steps });
  } catch (error) {
    console.error("Shop setup error:", error);
    return NextResponse.json({ error: "Couldn't load your setup" }, { status: 500 });
  }
}
