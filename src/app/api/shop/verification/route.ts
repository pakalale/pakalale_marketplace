import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import { addDocument, removePapers, verificationView, VerifyError } from "@/lib/shopVerification";

async function owner(request: NextRequest) {
  const user = await getSessionUser(request);
  if (!user) return { response: NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 }) };
  if (user.role !== "shop_owner" && user.role !== "admin") return { response: NextResponse.json({ error: "Not allowed for this account", code: "FORBIDDEN" }, { status: 403 }) };
  return { user };
}

function failed(error: unknown, what: string) {
  if (error instanceof VerifyError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  console.error(`Verification ${what} error:`, error);
  return NextResponse.json({ error: `Couldn't ${what}` }, { status: 500 });
}

/** Where the owner's verification stands, with the photos (opened through /api/shops/documents). */
export async function GET(request: NextRequest) {
  try {
    const auth = await owner(request);
    if (auth.response) return auth.response;
    const view = await verificationView(auth.user.id);
    if (!view) return NextResponse.json({ error: "You don't have a shop yet", code: "NO_SHOP" }, { status: 404 });
    return NextResponse.json(view);
  } catch (error) {
    return failed(error, "load your verification");
  }
}

/** Add one photo: multipart `key` (nrcFront, nrcBack, shopFront, ownerInShop, papers) and `file`. Stored privately. */
export async function POST(request: NextRequest) {
  try {
    const auth = await owner(request);
    if (auth.response) return auth.response;
    const form = await request.formData().catch(() => null);
    const key = form?.get("key");
    const file = form?.get("file");
    if (typeof key !== "string" || !(file instanceof File)) return NextResponse.json({ error: "Send a photo" }, { status: 400 });
    return NextResponse.json(await addDocument(auth.user.id, key, file));
  } catch (error) {
    return failed(error, "save the photo");
  }
}

/** Remove the optional papers (`?key=papers`); photos are replaced instead. */
export async function DELETE(request: NextRequest) {
  try {
    const auth = await owner(request);
    if (auth.response) return auth.response;
    if (request.nextUrl.searchParams.get("key") !== "papers") return NextResponse.json({ error: "Only the papers can be removed" }, { status: 400 });
    return NextResponse.json(await removePapers(auth.user.id));
  } catch (error) {
    return failed(error, "remove the papers");
  }
}
