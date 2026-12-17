import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import { openShop, openShopContext, OpenShopError } from "@/lib/openShop";

export async function GET(request: NextRequest) {
  const user = await getSessionUser(request);
  if (!user) return NextResponse.json({ error: "Sign in first", code: "AUTH_REQUIRED" }, { status: 401 });
  try {
    return NextResponse.json(await openShopContext(user.id));
  } catch (error) {
    console.error("Open shop context error:", error);
    return NextResponse.json({ error: "Could not load this page" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const user = await getSessionUser(request);
  if (!user) return NextResponse.json({ error: "Sign in first", code: "AUTH_REQUIRED" }, { status: 401 });
  try {
    const body = await request.json().catch(() => ({}));
    return NextResponse.json(await openShop(user.id, body), { status: 201 });
  } catch (error) {
    if (error instanceof OpenShopError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    console.error("Open shop error:", error);
    return NextResponse.json({ error: "Could not open your shop. Try again." }, { status: 500 });
  }
}
