import type { NextRequest } from "next/server";
import { adminJson, logAdminAction } from "@/lib/adminRoute";
import { broadcastsAdmin, CatalogueError, countAudience, sendBroadcast } from "@/lib/adminCatalogue";

export function GET(request: NextRequest) {
  return adminJson(request, "broadcasts:send", () => broadcastsAdmin(), "Admin broadcasts");
}

/** { action: "count" | "test" | "send", audience, marketIds, message } */
export function POST(request: NextRequest) {
  return adminJson(request, "broadcasts:send", async (admin) => {
    const body = await request.json().catch(() => ({}));
    if (body.action === "count") return countAudience(body);
    if (body.action === "test") return sendBroadcast(body, admin.id, admin.id);
    if (body.action !== "send") throw new CatalogueError("Unknown action");
    const result = await sendBroadcast(body, admin.id);
    await logAdminAction({ admin, action: "broadcast.send", targetType: "system", targetId: result.id, targetLabel: `${result.sent} people`, details: { audience: body.audience, marketIds: body.marketIds, message: body.message } });
    return result;
  }, "Admin broadcast");
}
