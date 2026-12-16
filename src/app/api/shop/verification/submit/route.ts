import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import { submitDocuments, VerifyError } from "@/lib/shopVerification";

/** Send the photos for checking. */
export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser(request);
    if (!user) return NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 });
    if (user.role !== "shop_owner" && user.role !== "admin") return NextResponse.json({ error: "Not allowed for this account", code: "FORBIDDEN" }, { status: 403 });
    return NextResponse.json(await submitDocuments(user.id));
  } catch (error) {
    if (error instanceof VerifyError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    console.error("Verification submit error:", error);
    return NextResponse.json({ error: "Couldn't send your photos" }, { status: 500 });
  }
}
