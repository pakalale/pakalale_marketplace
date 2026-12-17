import type { NextRequest } from "next/server";
import { AccountError } from "@/lib/account";
import { withUser } from "@/lib/accountRoute";
import { isPushKind, pushPreferences, setPushPreference } from "@/lib/notificationPrefs";

export function GET(request: NextRequest) {
  return withUser(request, async (id) => ({ push: await pushPreferences(id) }), "Notification settings");
}

export function PUT(request: NextRequest) {
  return withUser(request, async (id) => {
    const { kind, push } = await request.json().catch(() => ({}));
    if (!isPushKind(kind) || typeof push !== "boolean") throw new AccountError("Unknown setting");
    await setPushPreference(id, kind, push);
    return { push: await pushPreferences(id) };
  }, "Notification setting");
}
