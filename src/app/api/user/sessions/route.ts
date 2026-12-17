import { NextResponse, type NextRequest } from "next/server";
import { signOutOtherSessions } from "@/lib/account";
import { withUser } from "@/lib/accountRoute";
import { setSessionCookie } from "@/lib/session";

/** "Sign out everywhere else". */
export function DELETE(request: NextRequest) {
  return withUser(request, async (id) => {
    await signOutOtherSessions(id);
    const response = NextResponse.json({ ok: true });
    setSessionCookie(request, response, id);
    return response;
  }, "Sign out other sessions");
}
