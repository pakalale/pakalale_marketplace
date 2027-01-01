import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { hashEmailToken, MIN_PASSWORD_LENGTH } from "@/lib/authTokens";
import { setSessionCookie } from "@/lib/session";
import { toClientUser } from "@/lib/authUser";

async function liveToken(token: unknown) {
  if (typeof token !== "string" || token.length < 32) return null;
  return prisma.authToken.findFirst({
    where: { tokenHash: hashEmailToken(token), purpose: "PasswordReset", consumedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true, userId: true },
  });
}

/** Lets the page say "this link has expired" before anyone types a password. */
export async function GET(request: NextRequest) {
  const found = await liveToken(request.nextUrl.searchParams.get("token")).catch(() => null);
  return NextResponse.json({ valid: Boolean(found) });
}

export async function POST(request: NextRequest) {
  try {
    const { token, password } = await request.json().catch(() => ({}));
    if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
      return NextResponse.json({ error: `Use at least ${MIN_PASSWORD_LENGTH} characters` }, { status: 400 });
    }
    if (password.length > 200) return NextResponse.json({ error: "Use a shorter password" }, { status: 400 });
    const found = await liveToken(token);
    if (!found) return NextResponse.json({ error: "This link has expired or was already used.", code: "LINK_EXPIRED" }, { status: 400 });

    const passwordHash = await bcrypt.hash(password, 12);
    const now = new Date();
    const user = await prisma.$transaction(async (tx) => {
      const claimed = await tx.authToken.updateMany({ where: { id: found.id, consumedAt: null }, data: { consumedAt: now } });
      if (claimed.count !== 1) return null;
      const owner = await tx.user.findUnique({ where: { id: found.userId }, select: { role: true, status: true, emailVerifiedAt: true } });
      if (!owner || owner.role === "Admin" || owner.status === "Suspended") return null;
      // passwordChangedAt signs out every other device. The link also proves
      // the person reads this inbox, so an unconfirmed email counts as confirmed.
      return tx.user.update({
        where: { id: found.userId },
        data: { passwordHash, passwordChangedAt: now, ...(owner.emailVerifiedAt ? {} : { emailVerifiedAt: now, emailVerificationSentAt: null }) },
      });
    });
    if (!user) return NextResponse.json({ error: "This link has expired or was already used.", code: "LINK_EXPIRED" }, { status: 400 });

    const response = NextResponse.json(user.deletionScheduledFor ? { closing: { on: user.deletionScheduledFor.toISOString() } } : { user: toClientUser(user) });
    setSessionCookie(request, response, user.id);
    return response;
  } catch (error) {
    console.error("Password reset error:", error);
    return NextResponse.json({ error: "Could not save the new password. Try again." }, { status: 500 });
  }
}
