import { NextRequest, NextResponse } from "next/server";
import { closeLookingFor, editLookingFor, findLooking, lookingDetail, lookingState, readLookingInput } from "@/lib/lookingFor";
import { getSessionUser } from "@/lib/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The request behind a Looking-for post. Everyone learns whether it is still
 * open; the buyer also gets every shop's reply and how many saw it, and a
 * shop gets its own reply.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ postId: string }> }) {
  try {
    const { postId } = await params;
    if (!UUID.test(postId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const session = await getSessionUser(request);
    const detail = await lookingDetail(postId, session ? { id: session.id, role: session.role } : null);
    if (!detail) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ looking: detail });
  } catch (error) {
    console.error("Looking GET error:", error);
    return NextResponse.json({ error: "Couldn't load this post" }, { status: 500 });
  }
}

/** The buyer edits the request or closes it ({ close: true }). */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ postId: string }> }) {
  try {
    const { postId } = await params;
    if (!UUID.test(postId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const user = await getSessionUser(request);
    if (!user) return NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 });
    const record = await findLooking(postId);
    if (!record) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (record.customerId !== user.id && user.role !== "admin") return NextResponse.json({ error: "Only the person who posted it can change it", code: "FORBIDDEN" }, { status: 403 });
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    if (body.close === true) {
      if (lookingState(record) === "open") await closeLookingFor(record.id);
      return NextResponse.json({ closed: true });
    }
    if (lookingState(record) !== "open") return NextResponse.json({ error: "This post is closed. Post a new one instead.", code: "CLOSED" }, { status: 409 });
    const input = await readLookingInput(body);
    if ("error" in input) return NextResponse.json({ error: input.error, code: "INVALID_LOOKING" }, { status: 400 });
    await editLookingFor(postId, record.id, input);
    return NextResponse.json({ saved: true });
  } catch (error) {
    console.error("Looking PATCH error:", error);
    return NextResponse.json({ error: "Couldn't save. Try again." }, { status: 500 });
  }
}
