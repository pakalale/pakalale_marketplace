import type { NextRequest } from "next/server";
import { accountSummary, updateProfile } from "@/lib/account";
import { withUser } from "@/lib/accountRoute";
import { toClientUser } from "@/lib/authUser";

export function GET(request: NextRequest) {
  return withUser(request, (id) => accountSummary(id), "Account summary");
}

/** Edit profile: name, phone, nearest market, photo. Email is read-only for now. */
export function PATCH(request: NextRequest) {
  return withUser(request, async (id) => {
    const body = await request.json().catch(() => ({}));
    const user = await updateProfile(id, body);
    return { user: toClientUser(user) };
  }, "Profile update");
}
