import type { NextRequest } from "next/server";
import { asOwner } from "@/lib/shopSettingsRoute";
import { saveHours, saveLocation, savePayments, saveProfile, shopSettings, ShopSettingsError } from "@/lib/shopSettings";

export function GET(request: NextRequest) {
  return asOwner(request, (id) => shopSettings(id), "Shop settings");
}

/** One section at a time: { section: "profile" | "location" | "hours" | "payments", data }. */
export function PATCH(request: NextRequest) {
  return asOwner(request, async (id) => {
    const { section, data } = await request.json().catch(() => ({}));
    if (section === "profile") await saveProfile(id, data ?? {});
    else if (section === "location") await saveLocation(id, data ?? {});
    else if (section === "hours") await saveHours(id, data);
    else if (section === "payments") await savePayments(id, data);
    else throw new ShopSettingsError("Unknown section");
    return shopSettings(id);
  }, "Shop settings save");
}
