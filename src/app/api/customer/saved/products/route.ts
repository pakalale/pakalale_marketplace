import { NextRequest, NextResponse } from "next/server";
import { loadSavedProducts, saveProducts } from "@/lib/savedProducts";
import { getSessionUser } from "@/lib/session";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Merge hearts from this browser into the account (after signing in, or saved
 * while signed out), then return the account's saved products.
 */
export async function PUT(request: NextRequest) {
  const session = await getSessionUser(request);
  if (!session) return NextResponse.json({ error: "Sign in to save products", code: "AUTH_REQUIRED" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const ids: unknown[] = Array.isArray(body.productIds) ? body.productIds : [];
  if (ids.length > 500 || !ids.every((id) => typeof id === "string" && UUID_PATTERN.test(id))) {
    return NextResponse.json({ error: "Invalid products", code: "INVALID" }, { status: 400 });
  }
  try {
    await saveProducts(session.id, ids as string[]);
    return NextResponse.json({ products: await loadSavedProducts(session.id) });
  } catch (error) {
    console.error("Saved merge error:", error);
    return NextResponse.json({ error: "Couldn't update Saved" }, { status: 500 });
  }
}
