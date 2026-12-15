import { NextRequest, NextResponse } from "next/server";
import { replyToLooking } from "@/lib/lookingFor";
import { getSessionUser } from "@/lib/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A shop answers a Looking-for post with one of its products. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ postId: string }> }) {
  try {
    const { postId } = await params;
    if (!UUID.test(postId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const user = await getSessionUser(request);
    if (!user) return NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 });
    if (!["shop_owner", "admin"].includes(user.role)) return NextResponse.json({ error: "Not allowed for this account", code: "FORBIDDEN" }, { status: 403 });
    const body = (await request.json().catch(() => null)) as { productId?: unknown; message?: unknown } | null;
    if (!body || typeof body.productId !== "string" || !UUID.test(body.productId)) return NextResponse.json({ error: "Choose a product from your shop." }, { status: 400 });
    const result = await replyToLooking({ postId, ownerId: user.id, productId: body.productId, message: typeof body.message === "string" ? body.message : null });
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ chatId: result.chatId }, { status: 201 });
  } catch (error) {
    console.error("Looking reply error:", error);
    return NextResponse.json({ error: "Couldn't send your reply. Try again." }, { status: 500 });
  }
}
