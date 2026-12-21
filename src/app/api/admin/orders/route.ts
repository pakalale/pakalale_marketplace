import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { adminOrders, type AdminOrderFilter } from "@/lib/adminOrders";

const FILTERS: AdminOrderFilter[] = ["all", "no_reply", "waiting", "ready", "collected", "cancelled", "disputes"];
const STATUS_WORDS: Record<string, string> = { no_reply: "No reply", waiting: "Awaiting shop", confirmed: "Confirmed", ready: "Ready for pickup", collected: "Collected", cancelled: "Cancelled" };

// A cell starting with = + - @ would run as a formula in a spreadsheet.
const cell = (v: string | number) => {
  const s = String(v);
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request, "transactions:read");
  if (auth.response) return auth.response;
  const p = request.nextUrl.searchParams;
  const filter = FILTERS.find((f) => f === p.get("filter")) ?? "all";
  const q = (p.get("q") ?? "").slice(0, 80);
  try {
    if (p.get("format") === "csv") {
      const data = await adminOrders({ filter, q, page: 1, limit: 5000 });
      const lines = [
        ["Order", "Placed", "Buyer", "Shop", "Total (K)", "Status", "Dispute open"].join(","),
        ...data.orders.map((o) => [o.ref, o.createdAt, o.buyer, o.shop.name, o.total, STATUS_WORDS[o.status], o.dispute ? "yes" : "no"].map(cell).join(",")),
      ];
      return new NextResponse(lines.join("\n"), {
        headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="pakalale-orders-${filter}-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "private, no-store" },
      });
    }
    const page = Math.max(1, Number.parseInt(p.get("page") ?? "1", 10) || 1);
    return NextResponse.json(await adminOrders({ filter, q, page }), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Admin orders error:", error);
    return NextResponse.json({ error: "Could not load orders" }, { status: 500 });
  }
}
