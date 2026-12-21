import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/lib/session";
import { ShopSettingsError } from "@/lib/shopSettings";

/** The signed-in shop owner for /api/shop/settings, with one error shape. */
export async function asOwner<T>(request: NextRequest, run: (ownerId: string) => Promise<T>, label: string) {
  const session = await getSessionUser(request);
  if (!session) return NextResponse.json({ error: "Sign in first", code: "AUTH_REQUIRED" }, { status: 401 });
  if (session.role !== "shop_owner") return NextResponse.json({ error: "Only shop owners can change shop settings" }, { status: 403 });
  try {
    return NextResponse.json((await run(session.id)) ?? { ok: true });
  } catch (error) {
    if (error instanceof ShopSettingsError) return NextResponse.json({ error: error.message, field: error.field }, { status: error.status });
    console.error(`${label} error:`, error);
    return NextResponse.json({ error: "Something went wrong. Try again." }, { status: 500 });
  }
}
