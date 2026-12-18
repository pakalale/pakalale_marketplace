import type { NextRequest } from "next/server";
import { adminJson } from "@/lib/adminRoute";
import { contentPages } from "@/lib/adminInsights";

export function GET(request: NextRequest) {
  return adminJson(request, "catalogue:read", () => contentPages(), "Admin content");
}
