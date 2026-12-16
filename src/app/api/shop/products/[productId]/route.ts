import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import {
  deleteShopProduct,
  productCategories,
  readShopProduct,
  setProductStock,
  setProductVisible,
  shopProductDetail,
  updateShopProduct,
} from "@/lib/shopProducts";

type Ctx = { params: Promise<{ productId: string }> };

async function owner(request: NextRequest) {
  const user = await getSessionUser(request);
  if (!user) return { response: NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 }) };
  if (user.role !== "shop_owner" && user.role !== "admin") return { response: NextResponse.json({ error: "Only shops have products", code: "FORBIDDEN" }, { status: 403 }) };
  return { user };
}

const reply = (result: object & { error?: string; status?: number; code?: string }) =>
  "error" in result && result.error
    ? NextResponse.json({ error: result.error, code: result.code }, { status: result.status ?? 400 })
    : NextResponse.json(result);

export async function GET(request: NextRequest, { params }: Ctx) {
  try {
    const auth = await owner(request);
    if (auth.response) return auth.response;
    const { productId } = await params;
    const [product, categories] = await Promise.all([shopProductDetail(auth.user.id, productId), productCategories()]);
    if (!product) return NextResponse.json({ error: "Product not found" }, { status: 404 });
    return NextResponse.json({ product, categories });
  } catch (error) {
    console.error("Shop product GET error:", error);
    return NextResponse.json({ error: "Couldn't load the product" }, { status: 500 });
  }
}

/** Saves the whole edit form. */
export async function PUT(request: NextRequest, { params }: Ctx) {
  try {
    const auth = await owner(request);
    if (auth.response) return auth.response;
    const { productId } = await params;
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    const input = readShopProduct(body, { adding: false });
    if ("error" in input) return NextResponse.json({ error: input.error }, { status: input.status });
    return reply(await updateShopProduct(auth.user.id, productId, input));
  } catch (error) {
    console.error("Shop product PUT error:", error);
    return NextResponse.json({ error: "Couldn't save. Try again." }, { status: 500 });
  }
}

/** Quick changes from the list: { visible } or { stock }. */
export async function PATCH(request: NextRequest, { params }: Ctx) {
  try {
    const auth = await owner(request);
    if (auth.response) return auth.response;
    const { productId } = await params;
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (body && typeof body.visible === "boolean") return reply(await setProductVisible(auth.user.id, productId, body.visible));
    if (body && body.stock !== undefined) return reply(await setProductStock(auth.user.id, productId, Number(body.stock)));
    return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
  } catch (error) {
    console.error("Shop product PATCH error:", error);
    return NextResponse.json({ error: "Couldn't save. Try again." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  try {
    const auth = await owner(request);
    if (auth.response) return auth.response;
    const { productId } = await params;
    return reply(await deleteShopProduct(auth.user.id, productId));
  } catch (error) {
    console.error("Shop product DELETE error:", error);
    return NextResponse.json({ error: "Couldn't delete. Try again." }, { status: 500 });
  }
}
