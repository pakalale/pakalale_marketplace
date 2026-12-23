import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { appUrl } from "@/lib/email";
import { GOOGLE_STATE_COOKIE, type GoogleProfile, type GoogleState, exchangeGoogleCode, googleConfig, isPreloadCopy } from "@/lib/google";
import { cookieOptions, setSessionCookie } from "@/lib/session";
import { normalizeEmail } from "@/lib/authTokens";

function readState(request: NextRequest): GoogleState | null {
  try {
    const value = JSON.parse(request.cookies.get(GOOGLE_STATE_COOKIE)?.value || "");
    return typeof value?.state === "string" && typeof value?.verifier === "string" ? value : null;
  } catch {
    return null;
  }
}

async function accountFor(profile: GoogleProfile, intent: GoogleState["intent"]) {
  return prisma.$transaction(async (tx) => {
    const byGoogle = await tx.user.findUnique({ where: { googleId: profile.sub } });
    if (byGoogle) {
      if (intent === "signup" && byGoogle.role !== "Customer") throw new Error("google_account_type_exists");
      return byGoogle;
    }

    const email = normalizeEmail(profile.email);
    const byEmail = await tx.user.findUnique({ where: { email } });
    if (byEmail) {
      if (!byEmail.emailVerifiedAt) throw new Error("google_email_needs_verification");
      if (intent === "signup" && byEmail.role !== "Customer") throw new Error("google_account_type_exists");
      return tx.user.update({
        where: { id: byEmail.id },
        data: {
          googleId: profile.sub,
          authProvider: "google",
          ...(byEmail.avatarUrl || !profile.picture ? {} : { avatarUrl: profile.picture }),
        },
      });
    }

    const [firstName, ...lastParts] = (profile.name || email.split("@")[0]).split(" ");
    const user = await tx.user.create({
      data: {
        email,
        googleId: profile.sub,
        authProvider: "google",
        firstName: profile.givenName || firstName,
        lastName: profile.familyName || lastParts.join(" "),
        avatarUrl: profile.picture,
        role: "Customer",
        emailVerifiedAt: new Date(),
      },
    });
    await tx.notification.create({
      data: {
        userId: user.id,
        type: "System",
        title: "Welcome to Pakalale!",
        message: `Hey ${user.firstName}! Start by browsing shops and products.`,
        actionUrl: "/customer",
      },
    });
    return user;
  });
}

export async function GET(request: NextRequest) {
  if (isPreloadCopy(request)) return new NextResponse(null, { status: 204 });
  const base = appUrl(request);
  const params = request.nextUrl.searchParams;
  const state = readState(request);
  const finish = (query: string) => {
    const isError = query.startsWith("error=");
    const destination = state?.popup
      ? `/google-done?${isError ? `status=error&${query}` : "status=done"}`
      : `/login?${query}`;
    const response = NextResponse.redirect(new URL(destination, base), 303);
    response.cookies.set(GOOGLE_STATE_COOKIE, "", { ...cookieOptions(request), path: "/api/auth/google", maxAge: 0 });
    return response;
  };

  if (params.get("error")) return finish("error=google_cancelled");
  const config = googleConfig();
  const code = params.get("code");
  if (!config) return finish("error=google_unavailable");
  if (!state || !code || params.get("state") !== state.state) return finish("error=google_failed");

  try {
    const profile = await exchangeGoogleCode(request, config, code, state);
    if (!profile.emailVerified) return finish("error=google_unverified");
    const user = await accountFor(profile, state.intent || "signin");
    if (!user) return finish("error=google_failed");

    const query = new URLSearchParams({ google: "done" });
    if (state.next) query.set("next", state.next);
    const response = finish(query.toString());
    setSessionCookie(request, response, user.id);
    return response;
  } catch (error) {
    console.error("Google sign-in error:", error);
    const code = error instanceof Error && ["google_email_needs_verification", "google_account_type_exists"].includes(error.message)
      ? error.message
      : "google_failed";
    return finish(`error=${code}`);
  }
}