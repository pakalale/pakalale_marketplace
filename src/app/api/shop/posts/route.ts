import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import { createShopPost, readShopPost } from "@/lib/shopPosts";

/** A shop posts a new arrival, a promotion, a featured product or a plain post. */
export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser(request);
    if (!user) return NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 });
    if (user.role !== "shop_owner" && user.role !== "admin") return NextResponse.json({ error: "Only shops can post this", code: "FORBIDDEN" }, { status: 403 });
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    const input = readShopPost(body);
    if ("error" in input) return NextResponse.json({ error: input.error }, { status: input.status });
    const result = await createShopPost(user.id, input);
    if ("error" in result) return NextResponse.json({ error: result.error, code: result.code }, { status: result.status });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    console.error("Shop post error:", error);
    return NextResponse.json({ error: "Couldn't post. Try again." }, { status: 500 });
  }
}
