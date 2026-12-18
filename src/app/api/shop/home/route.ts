import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { postStats, shopHomeData } from "@/lib/shopHome";

/** Everything the shop home shows, for the signed-in owner's own shop. */
export async function GET(request: NextRequest) {
  try {
    const user = await getSessionUser(request);
    if (!user) return NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 });
    if (user.role !== "shop_owner" && user.role !== "admin") return NextResponse.json({ error: "Not allowed for this account", code: "FORBIDDEN" }, { status: 403 });
    const home = await shopHomeData(user.id);
    if (!home) return NextResponse.json({ error: "You don't have a shop yet", code: "NO_SHOP" }, { status: 404 });
    const last = await prisma.feedPost.findFirst({
      where: { authorId: user.id, postType: { not: "CustomerRequest" } },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });
    const lastPost = last ? { id: last.id, stats: await postStats(last.id, home.shop.id) } : null;
    return NextResponse.json({ ...home, lastPost });
  } catch (error) {
    console.error("Shop home error:", error);
    return NextResponse.json({ error: "Couldn't load your shop home" }, { status: 500 });
  }
}
