import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/lib/session";
import { AccountError } from "@/lib/account";

/** The signed-in caller for the /api/user/* settings routes, and one error shape for all of them. */
export async function withUser<T>(request: NextRequest, run: (userId: string) => Promise<T>, label: string) {
  const session = await getSessionUser(request);
  if (!session) return NextResponse.json({ error: "Sign in first", code: "AUTH_REQUIRED" }, { status: 401 });
  try {
    const result = await run(session.id);
    return result instanceof NextResponse ? result : NextResponse.json(result ?? { ok: true });
  } catch (error) {
    if (error instanceof AccountError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    console.error(`${label} error:`, error);
    return NextResponse.json({ error: "Something went wrong. Try again." }, { status: 500 });
  }
}
