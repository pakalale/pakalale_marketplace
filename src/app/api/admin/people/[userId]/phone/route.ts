import { NextResponse, type NextRequest } from "next/server";
import { logAdminAction, requireAdmin } from "@/lib/adminAuth";
import { personPhone } from "@/lib/adminPeople";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The full number, once asked for; each look is written to the audit log. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ userId: string }> }) {
  const auth = await requireAdmin(request, "users:read");
  if (auth.response) return auth.response;
  const { userId } = await params;
  if (!UUID.test(userId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const u = await personPhone(userId);
  if (!u) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!u.phone) return NextResponse.json({ error: "No number saved" }, { status: 404 });
  await logAdminAction({ admin: auth.admin, action: "phone.reveal", targetType: "user", targetId: userId, targetLabel: `${u.firstName} ${u.lastName}`.trim() });
  return NextResponse.json({ phone: u.phone }, { headers: { "Cache-Control": "private, no-store" } });
}
