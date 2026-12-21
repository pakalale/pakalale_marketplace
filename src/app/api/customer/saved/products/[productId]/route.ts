import { NextRequest, NextResponse } from "next/server";
import { saveProducts, unsaveProduct } from "@/lib/savedProducts";
import { getSessionUser } from "@/lib/session";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Context = { params: Promise<{ productId: string }> };

async function guard(request: NextRequest, params: Context["params"]) {
  const session = await getSessionUser(request);
  if (!session) return { response: NextResponse.json({ error: "Sign in to save products", code: "AUTH_REQUIRED" }, { status: 401 }) };
  const { productId } = await params;
  if (!UUID_PATTERN.test(productId)) return { response: NextResponse.json({ error: "Product not found" }, { status: 404 }) };
  return { userId: session.id, productId };
}

/** Heart a product. Saving twice is fine. */
export async function POST(request: NextRequest, { params }: Context) {
  const auth = await guard(request, params);
  if ("response" in auth) return auth.response;
  try {
    await saveProducts(auth.userId, [auth.productId]);
    return NextResponse.json({ saved: true });
  } catch (error) {
    console.error("Save product error:", error);
    return NextResponse.json({ error: "Couldn't save the product" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  const auth = await guard(request, params);
  if ("response" in auth) return auth.response;
  try {
    await unsaveProduct(auth.userId, auth.productId);
    return NextResponse.json({ saved: false });
  } catch (error) {
    console.error("Unsave product error:", error);
    return NextResponse.json({ error: "Couldn't remove the product from Saved" }, { status: 500 });
  }
}
