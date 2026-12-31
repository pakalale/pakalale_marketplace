import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClosingAccount, getSessionUser } from "@/lib/session";
import { toClientUser } from "@/lib/authUser";

export async function GET(request: NextRequest) {
  try {
    // Every public page asks whether the visitor is signed in, so "no" is a
    // normal answer (200 with no user), not an error the browser logs.
    const user = await getSessionUser(request);
    if (!user) {
      // Google sign-in learns here that the account is waiting to be deleted.
      const closing = await getClosingAccount(request);
      return NextResponse.json({ user: null, ...(closing ? { closing: { on: closing.on.toISOString() } } : {}) });
    }
    const profile = await prisma.user.findUnique({ where: { id: user.id } });
    if (!profile || profile.status === "Suspended") return NextResponse.json({ user: null });
    return NextResponse.json({ user: toClientUser(profile) });
  } catch (error) {
    console.error("Session check error:", error);
    return NextResponse.json({ error: "Could not check session" }, { status: 500 });
  }
}
