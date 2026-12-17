import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { shopsList, type ShopFilter } from "@/lib/adminShopsView";

const FILTERS: ShopFilter[] = ["all", "verified", "pending", "not_verified", "suspended"];
const cell = (v: string | number | null) => {
  const s = String(v ?? "");
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request, "shops:read");
  if (auth.response) return auth.response;
  const p = request.nextUrl.searchParams;
  const filter = FILTERS.find((f) => f === p.get("filter")) ?? "all";
  try {
    const data = await shopsList(filter, (p.get("q") ?? "").slice(0, 80));
    if (p.get("format") === "csv") {
      const lines = [["Shop", "Owner", "Market", "Status", "Products", "Orders, 30 days", "Rating"].join(","), ...data.shops.map((s) => [s.name, s.owner, s.market, s.status, s.products, s.orders30, s.rating ?? ""].map(cell).join(","))];
      return new NextResponse(lines.join("\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="pakalale-shops-${filter}-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "private, no-store" } });
    }
    return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Admin shops list error:", error);
    return NextResponse.json({ error: "Could not load shops" }, { status: 500 });
  }
}
