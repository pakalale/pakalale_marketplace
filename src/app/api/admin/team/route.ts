import type { NextRequest } from "next/server";
import { adminJson } from "@/lib/adminRoute";
import { teamAdmin } from "@/lib/adminInsights";

export function GET(request: NextRequest) {
  return adminJson(request, "users:read", () => teamAdmin(), "Admin team");
}
