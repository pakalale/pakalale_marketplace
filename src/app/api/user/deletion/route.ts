import { NextResponse, type NextRequest } from "next/server";
import { cancelDeletion, deletionCheck, requestDeletion } from "@/lib/accountDeletion";
import { withUser } from "@/lib/accountRoute";
import { toClientUser } from "@/lib/authUser";
import { appUrl, sendAccountClosingEmail } from "@/lib/email";
import { prisma } from "@/lib/prisma";
import { clearSessionCookie, getClosingAccount } from "@/lib/session";

/** The session cookie travels with requests from other sites, so these only answer our own pages. */
function fromElsewhere(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== (request.headers.get("x-forwarded-host") ?? request.headers.get("host"));
  } catch {
    return true;
  }
}
const refuse = () => NextResponse.json({ error: "Not allowed", code: "FORBIDDEN" }, { status: 403 });

/** Before asking: what's in the way. After asking: the date. */
export async function GET(request: NextRequest) {
  const closing = await getClosingAccount(request);
  if (closing) return NextResponse.json({ closing: { on: closing.on.toISOString() } }, { headers: { "Cache-Control": "private, no-store" } });
  return withUser(request, (id) => deletionCheck(id), "Deletion check");
}

/** "Delete my account": starts the 30 days and signs this device out with the others. */
export async function POST(request: NextRequest) {
  if (fromElsewhere(request)) return refuse();
  return withUser(request, async (id) => {
    const body = await request.json().catch(() => ({}));
    const { on, email, firstName } = await requestDeletion(id, { password: body?.password, confirm: body?.confirm });
    // The account is already closing; an email that can't be sent mustn't undo or hide that.
    await sendAccountClosingEmail(email, firstName, on, `${appUrl(request)}/login`).catch((error) => console.error("Account closing email failed:", error));
    const response = NextResponse.json({ closing: { on: on.toISOString() } });
    clearSessionCookie(request, response);
    return response;
  }, "Account deletion");
}

/** "Keep my account", for someone who signed in during the 30 days. */
export async function DELETE(request: NextRequest) {
  if (fromElsewhere(request)) return refuse();
  const closing = await getClosingAccount(request);
  if (!closing) return NextResponse.json({ error: "Sign in first", code: "AUTH_REQUIRED" }, { status: 401 });
  try {
    if (!(await cancelDeletion(closing.id))) return NextResponse.json({ error: "This account has already been deleted." }, { status: 410 });
    const user = await prisma.user.findUniqueOrThrow({ where: { id: closing.id } });
    return NextResponse.json({ user: toClientUser(user) });
  } catch (error) {
    console.error("Keep account error:", error);
    return NextResponse.json({ error: "Something went wrong. Try again." }, { status: 500 });
  }
}
