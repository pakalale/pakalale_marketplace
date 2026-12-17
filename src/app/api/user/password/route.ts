import { NextResponse, type NextRequest } from "next/server";
import { changePassword } from "@/lib/account";
import { withUser } from "@/lib/accountRoute";
import { setSessionCookie } from "@/lib/session";

/** Other devices are signed out; this one gets a fresh cookie and stays in. */
export function POST(request: NextRequest) {
  return withUser(request, async (id) => {
    const { current, next } = await request.json().catch(() => ({}));
    await changePassword(id, current, next);
    const response = NextResponse.json({ ok: true });
    setSessionCookie(request, response, id);
    return response;
  }, "Password change");
}
