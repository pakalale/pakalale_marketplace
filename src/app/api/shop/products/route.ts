import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import { createShopProduct, productCategories, readShopProduct, shopProductList } from "@/lib/shopProducts";

async function owner(request: NextRequest) {
  const user = await getSessionUser(request);
  if (!user) return { response: NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 }) };
  if (user.role !== "shop_owner" && user.role !== "admin") return { response: NextResponse.json({ error: "Only shops have products", code: "FORBIDDEN" }, { status: 403 }) };
  return { user };
}

/** The shop's own products, hidden ones included, with the filter counts and the categories for the form. */
export async function GET(request: NextRequest) {
  try {
    const auth = await owner(request);
    if (auth.response) return auth.response;
    // The add form only needs the categories.
    if (request.nextUrl.searchParams.get("only") === "categories") return NextResponse.json({ categories: await productCategories() });
    const [list, categories] = await Promise.all([shopProductList(auth.user.id), productCategories()]);
    if (!list) return NextResponse.json({ error: "Set up your shop first", code: "NO_SHOP" }, { status: 404 });
    return NextResponse.json({ ...list, categories });
  } catch (error) {
    console.error("Shop products GET error:", error);
    return NextResponse.json({ error: "Couldn't load your products" }, { status: 500 });
  }
}

/** Adds a product or a service. */
export async function POST(request: NextRequest) {
  try {
    const auth = await owner(request);
    if (auth.response) return auth.response;
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    const input = readShopProduct(body, { adding: true });
    if ("error" in input) return NextResponse.json({ error: input.error }, { status: input.status });
    const result = await createShopProduct(auth.user.id, input);
    if ("error" in result) return NextResponse.json({ error: result.error, code: result.code }, { status: result.status });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    console.error("Shop products POST error:", error);
    return NextResponse.json({ error: "Couldn't add the product. Try again." }, { status: 500 });
  }
}
