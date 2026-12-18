import type { NextRequest } from "next/server";
import { adminJson } from "@/lib/adminRoute";
import { platformAnalytics } from "@/lib/adminInsights";

export function GET(request: NextRequest) {
  const d = Number(request.nextUrl.searchParams.get("days"));
  const days = d === 7 || d === 90 ? d : 14;
  return adminJson(request, "dashboard:read", () => platformAnalytics(days), "Admin analytics");
}
