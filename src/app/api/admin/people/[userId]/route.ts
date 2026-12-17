import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { personPanel } from "@/lib/adminPeople";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest, { params }: { params: Promise<{ userId: string }> }) {
  const auth = await requireAdmin(request, "users:read");
  if (auth.response) return auth.response;
  const { userId } = await params;
  if (!UUID.test(userId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    const person = await personPanel(userId);
    if (!person) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(person, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Admin person error:", error);
    return NextResponse.json({ error: "Could not load this person" }, { status: 500 });
  }
}
