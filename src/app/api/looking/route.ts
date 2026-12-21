import { NextRequest, NextResponse } from "next/server";
import { createLookingFor, lookingOptions, readLookingInput } from "@/lib/lookingFor";
import { getCached, setCache } from "@/lib/cache";
import { getSessionUser } from "@/lib/session";

/** Categories and markets for the Looking-for composer. */
export async function GET() {
  try {
    const cached = getCached("looking:options");
    if (cached) return NextResponse.json(cached);
    const options = await lookingOptions();
    setCache("looking:options", options, 5 * 60_000);
    return NextResponse.json(options);
  } catch (error) {
    console.error("Looking options error:", error);
    return NextResponse.json({ error: "Couldn't load the choices" }, { status: 500 });
  }
}

/** A buyer posts what they're looking for. Shops post their own kinds of post. */
export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser(request);
    if (!user) return NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 });
    if (!["customer", "admin"].includes(user.role)) return NextResponse.json({ error: "Not allowed for this account", code: "FORBIDDEN" }, { status: 403 });
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    const input = await readLookingInput(body);
    if ("error" in input) return NextResponse.json({ error: input.error, code: "INVALID_LOOKING" }, { status: 400 });
    const created = await createLookingFor(user.id, input);
    return NextResponse.json({ postId: created.postId }, { status: 201 });
  } catch (error) {
    console.error("Looking POST error:", error);
    return NextResponse.json({ error: "Couldn't post. Try again." }, { status: 500 });
  }
}
