import type { NextRequest } from "next/server";
import { adminJson, logAdminAction } from "@/lib/adminRoute";
import { bannersAdmin, saveBanner } from "@/lib/adminCatalogue";

export function GET(request: NextRequest) {
  return adminJson(request, "catalogue:read", () => bannersAdmin(), "Admin banners");
}

/** { id?, title, subtitle, starts, ends, categoryIds, action?: "draft" | "publish" | "stop" } */
export function POST(request: NextRequest) {
  return adminJson(request, "catalogue:write", async (admin) => {
    const body = await request.json().catch(() => ({}));
    const id = typeof body.id === "string" ? body.id : null;
    const result = await saveBanner(id, body, admin.id);
    await logAdminAction({ admin, action: `banner.${body.action ?? "save"}`, targetType: "settings", targetId: id ?? undefined, targetLabel: String(body.title ?? "") });
    return result;
  }, "Admin banner save");
}
