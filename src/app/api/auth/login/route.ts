import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { setSessionCookie } from "@/lib/session";
import { normalizeEmail } from "@/lib/authTokens";
import { toClientUser } from "@/lib/authUser";
import { getShopSubscriptionState } from "@/lib/monetisation";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const email = normalizeEmail(body.email);
    const { password } = body;

    if (!email || typeof password !== "string" || !password) {
      return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user?.passwordHash) {
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
    }

    if (user.role === "Admin") {
      return NextResponse.json({ error: "Administrative accounts must use the admin sign-in." }, { status: 403 });
    }

    if (user.status === "Suspended") {
      return NextResponse.json(
        { error: "This account has been suspended. Please contact support." },
        { status: 403 }
      );
    }

    if (!user.emailVerifiedAt) {
      return NextResponse.json(
        { error: "Please confirm your email before signing in.", code: "EMAIL_NOT_VERIFIED" },
        { status: 403 }
      );
    }

    // Waiting to be deleted: the cookie only opens the "Keep my account" page.
    if (user.deletionScheduledFor) {
      const response = NextResponse.json({ closing: { on: user.deletionScheduledFor.toISOString() } });
      setSessionCookie(request, response, user.id);
      return response;
    }

    const payload: Record<string, unknown> = { user: toClientUser(user) };
    if (user.role === "ShopOwner") {
      const shop = await prisma.shop.findFirst({ where: { ownerId: user.id }, select: { id: true } });
      if (shop) {
        const state = await getShopSubscriptionState(shop.id);
        payload.subscription = state;
      }
    }
    const response = NextResponse.json(payload);
    setSessionCookie(request, response, user.id);
    return response;
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
