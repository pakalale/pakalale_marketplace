import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createEmailToken, normalizeEmail, EMAIL_PATTERN } from "@/lib/authTokens";
import { appUrl, emailSendingAvailable, sendPasswordResetEmail } from "@/lib/email";

// The same answer whether or not the email has an account, so the form can't
// be used to find out who is signed up.
const GENERIC = { message: "If there's an account for that email, a link is on its way." };
const attempts = new Map<string, { count: number; resetAt: number }>();

// Best-effort per instance, like the confirmation resend.
function limited(key: string) {
  const now = Date.now();
  const previous = attempts.get(key);
  if (!previous || previous.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + 15 * 60_000 });
    return false;
  }
  previous.count += 1;
  return previous.count > 5;
}

export async function POST(request: NextRequest) {
  try {
    const email = normalizeEmail((await request.json().catch(() => ({}))).email);
    if (!EMAIL_PATTERN.test(email)) return NextResponse.json({ error: "Enter the email on your account" }, { status: 400 });
    if (!emailSendingAvailable()) {
      return NextResponse.json({ error: "We can't send emails right now, so passwords can't be reset here yet.", code: "EMAIL_OFF" }, { status: 503 });
    }
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    if (limited(ip) || limited(`email:${email}`)) {
      return NextResponse.json({ error: "Too many tries. Wait 15 minutes and try again." }, { status: 429 });
    }

    const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true, firstName: true, role: true, status: true } });
    // Admins reset through the platform owner; suspended accounts stay closed.
    if (!user || user.role === "Admin" || user.status === "Suspended") return NextResponse.json(GENERIC);

    const recent = await prisma.authToken.findFirst({
      where: { userId: user.id, purpose: "PasswordReset", createdAt: { gt: new Date(Date.now() - 60_000) } },
      select: { id: true },
    });
    if (recent) return NextResponse.json(GENERIC);

    const { token, hash } = createEmailToken();
    const now = new Date();
    await prisma.$transaction([
      // Only the newest link works.
      prisma.authToken.updateMany({ where: { userId: user.id, purpose: "PasswordReset", consumedAt: null }, data: { consumedAt: now } }),
      prisma.authToken.create({ data: { userId: user.id, purpose: "PasswordReset", tokenHash: hash, expiresAt: new Date(now.getTime() + 60 * 60_000) } }),
    ]);
    await sendPasswordResetEmail(user.email, user.firstName, `${appUrl(request)}/reset-password?token=${encodeURIComponent(token)}`);
    return NextResponse.json(GENERIC);
  } catch (error) {
    console.error("Password reset request error:", error);
    return NextResponse.json({ error: "Could not send the email. Try again shortly." }, { status: 500 });
  }
}
