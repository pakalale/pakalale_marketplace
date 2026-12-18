import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/lib/session";
import { publicProfile } from "@/lib/publicProfile";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest, { params }: { params: Promise<{ userId: string }> }) {
  const session = await getSessionUser(request);
  if (!session) return NextResponse.json({ error: "Sign in first", code: "AUTH_REQUIRED" }, { status: 401 });
  const { userId } = await params;
  if (!UUID.test(userId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    const profile = await publicProfile(userId, session.id);
    if (!profile) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(profile, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Public profile error:", error);
    return NextResponse.json({ error: "Could not load this profile" }, { status: 500 });
  }
}
