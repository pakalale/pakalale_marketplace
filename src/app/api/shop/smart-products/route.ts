import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import { smartIdeas } from "@/lib/smartProducts";

/** Ideas for the shop from its sales, stock, views and nearby searches. */
export async function GET(request: NextRequest) {
  try {
    const user = await getSessionUser(request);
    if (!user) return NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 });
    if (user.role !== "shop_owner" && user.role !== "admin") return NextResponse.json({ error: "Not allowed for this account", code: "FORBIDDEN" }, { status: 403 });
    const data = await smartIdeas(user.id);
    if (!data) return NextResponse.json({ error: "You don't have a shop yet", code: "NO_SHOP" }, { status: 404 });
    return NextResponse.json(data);
  } catch (error) {
    console.error("Smart products error:", error);
    return NextResponse.json({ error: "Couldn't load your ideas" }, { status: 500 });
  }
}
