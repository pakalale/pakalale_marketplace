import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import { rangeFor, recordWalkIn, SaleError, salesBook, salesCsv } from "@/lib/salesBook";

async function owner(request: NextRequest) {
  const user = await getSessionUser(request);
  if (!user) return { response: NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 }) };
  if (user.role !== "shop_owner" && user.role !== "admin") return { response: NextResponse.json({ error: "Not allowed for this account", code: "FORBIDDEN" }, { status: 403 }) };
  return { user };
}

/**
 * The sales book: `?range=today|week|month|dates&from=&to=&source=all|orders|walk_in`.
 * `&format=csv` downloads the same sales as a spreadsheet file.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await owner(request);
    if (auth.response) return auth.response;
    const q = request.nextUrl.searchParams;
    const range = rangeFor(q.get("range") ?? "today", new Date(), q.get("from"), q.get("to"));
    if (!range) return NextResponse.json({ error: "Choose a range: today, week, month, or two dates" }, { status: 400 });
    if (range.to.getTime() - range.from.getTime() > 400 * 86_400_000) return NextResponse.json({ error: "Pick a year or less" }, { status: 400 });
    const source = q.get("source") === "orders" ? "orders" : q.get("source") === "walk_in" ? "walk_in" : "all";
    const book = await salesBook(auth.user.id, range, source);
    if (!book) return NextResponse.json({ error: "You don't have a shop yet", code: "NO_SHOP" }, { status: 404 });
    if (q.get("format") === "csv") {
      const name = book.from === book.to ? `sales-${book.from}.csv` : `sales-${book.from}-to-${book.to}.csv`;
      return new NextResponse(salesCsv(book.entries), {
        headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" },
      });
    }
    return NextResponse.json(book);
  } catch (error) {
    console.error("Sales book GET error:", error);
    return NextResponse.json({ error: "Couldn't load your sales book" }, { status: 500 });
  }
}

/** Record a walk-in sale: { productId?, variantId?, name?, quantity, total, payment }. */
export async function POST(request: NextRequest) {
  try {
    const auth = await owner(request);
    if (auth.response) return auth.response;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Send the sale" }, { status: 400 });
    const sale = await recordWalkIn(auth.user.id, body);
    return NextResponse.json(sale, { status: 201 });
  } catch (error) {
    if (error instanceof SaleError) return NextResponse.json({ error: error.message, code: error.code, ...error.extra }, { status: error.status });
    console.error("Walk-in sale POST error:", error);
    return NextResponse.json({ error: "Couldn't save the sale" }, { status: 500 });
  }
}
