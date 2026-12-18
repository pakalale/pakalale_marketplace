import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { auditLog, type AuditFilter } from "@/lib/adminInsights";

const FILTERS: AuditFilter[] = ["everything", "private", "decisions", "settings"];
const cell = (v: string) => {
  const safe = /^[=+\-@]/.test(v) ? `'${v}` : v;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** Read-only: nothing in the app edits or deletes audit entries. */
export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request, "logs:read");
  if (auth.response) return auth.response;
  const p = request.nextUrl.searchParams;
  const filter = FILTERS.find((f) => f === p.get("filter")) ?? "everything";
  const q = (p.get("q") ?? "").slice(0, 80);
  try {
    if (p.get("format") === "csv") {
      const data = await auditLog(filter, q, 1, 10_000);
      const lines = [["When", "Who", "Did what", "To what"].join(","), ...data.entries.map((e) => [e.at, e.who, e.what, e.to].map(cell).join(","))];
      return new NextResponse(lines.join("\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="pakalale-audit-${filter}-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "private, no-store" } });
    }
    const page = Math.max(1, Number.parseInt(p.get("page") ?? "1", 10) || 1);
    return NextResponse.json(await auditLog(filter, q, page), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Audit log error:", error);
    return NextResponse.json({ error: "Could not load the audit log" }, { status: 500 });
  }
}
