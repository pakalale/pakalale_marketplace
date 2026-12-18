import type { NextRequest } from "next/server";
import { adminJson, logAdminAction } from "@/lib/adminRoute";
import { platformSettings, saveSupportPhone } from "@/lib/adminInsights";

export function GET(request: NextRequest) {
  return adminJson(request, "dashboard:read", () => platformSettings(), "Admin settings");
}

/** { supportPhone } — the number shown on Help and Contact. */
export function POST(request: NextRequest) {
  return adminJson(request, "users:roles", async (admin) => {
    const body = await request.json().catch(() => ({}));
    const result = await saveSupportPhone(body.supportPhone, admin.id);
    await logAdminAction({ admin, action: "settings.update", targetType: "settings", targetLabel: `Support number: ${result.supportPhone ?? "none"}` });
    return result;
  }, "Admin settings save");
}
