import type { NextRequest } from "next/server";
import { adminJson, logAdminAction } from "@/lib/adminRoute";
import { marketsAdmin, saveMarket } from "@/lib/adminCatalogue";

export function GET(request: NextRequest) {
  return adminJson(request, "locations:read", () => marketsAdmin(), "Admin markets");
}

/** { id?, name, areaId, hours, status, pin } — no id adds a market. */
export function POST(request: NextRequest) {
  return adminJson(request, "locations:write", async (admin) => {
    const body = await request.json().catch(() => ({}));
    const id = typeof body.id === "string" ? body.id : null;
    const result = await saveMarket(id, body);
    await logAdminAction({ admin, action: id ? "location.update" : "location.create", targetType: "location", targetId: id ?? undefined, targetLabel: String(body.name ?? ""), details: { status: body.status, hours: body.hours } });
    return result;
  }, "Admin market save");
}
