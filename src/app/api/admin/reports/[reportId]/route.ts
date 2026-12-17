import { NextResponse, type NextRequest } from "next/server";
import { logAdminAction, requireAdmin } from "@/lib/adminAuth";
import { actOnReport, reportDetail, ReportError } from "@/lib/adminReports";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KINDS = ["reply", "close", "warn", "urgent", "assign"] as const;

export async function GET(request: NextRequest, { params }: { params: Promise<{ reportId: string }> }) {
  const auth = await requireAdmin(request, "reports:read");
  if (auth.response) return auth.response;
  const { reportId } = await params;
  if (!UUID.test(reportId)) return NextResponse.json({ error: "Report not found" }, { status: 404 });
  try {
    const report = await reportDetail(reportId);
    if (!report) return NextResponse.json({ error: "Report not found" }, { status: 404 });
    return NextResponse.json(report, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Admin report error:", error);
    return NextResponse.json({ error: "Could not load the report" }, { status: 500 });
  }
}

/** { kind: "reply" | "close" | "warn" | "urgent" | "assign", message?, urgent? } */
export async function POST(request: NextRequest, { params }: { params: Promise<{ reportId: string }> }) {
  const auth = await requireAdmin(request, "reports:write");
  if (auth.response) return auth.response;
  const { reportId } = await params;
  if (!UUID.test(reportId)) return NextResponse.json({ error: "Report not found" }, { status: 404 });
  const body = await request.json().catch(() => ({}));
  const kind = KINDS.find((k) => k === body?.kind);
  if (!kind) return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  try {
    const done = await actOnReport(reportId, { kind, message: typeof body.message === "string" ? body.message : undefined, urgent: body.urgent === true, adminId: auth.admin.id });
    if (kind === "warn" && "shop" in done && done.shop) {
      await logAdminAction({ admin: auth.admin, action: "shop.warn", targetType: "shop", targetId: done.shop.id, targetLabel: done.shop.name, details: { reportId, note: body.message } });
    } else if (kind !== "assign" && kind !== "urgent") {
      await logAdminAction({ admin: auth.admin, action: `report.${kind}`, targetType: "system", targetId: reportId, targetLabel: "Report", details: { message: body.message } });
    }
    return NextResponse.json(await reportDetail(reportId));
  } catch (error) {
    if (error instanceof ReportError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Admin report action error:", error);
    return NextResponse.json({ error: "That didn't work. Try again." }, { status: 500 });
  }
}
