import type { NextRequest } from "next/server";
import { asOwner } from "@/lib/shopSettingsRoute";
import { addSpecialDay, removeSpecialDay, shopSettings, ShopSettingsError } from "@/lib/shopSettings";

export function POST(request: NextRequest) {
  return asOwner(request, async (id) => {
    await addSpecialDay(id, (await request.json().catch(() => ({}))) ?? {});
    return shopSettings(id);
  }, "Special day add");
}

export function DELETE(request: NextRequest) {
  return asOwner(request, async (id) => {
    const dayId = request.nextUrl.searchParams.get("id");
    if (!dayId || !/^[0-9a-f-]{36}$/i.test(dayId)) throw new ShopSettingsError("Unknown day");
    await removeSpecialDay(id, dayId);
    return shopSettings(id);
  }, "Special day remove");
}
