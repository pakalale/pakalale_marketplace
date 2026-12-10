import { NextRequest, NextResponse } from "next/server";
import { requireAdmin, logAdminAction } from "@/lib/adminAuth";
import { getPlatformConfig, countQualifyingShops, isShopActivationTriggered, ensureShopActivation } from "@/lib/monetisation";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdmin(request, "revenue:read");
    if (auth.response) return auth.response;
    const config = await getPlatformConfig();
    const qualifyingCount = await countQualifyingShops();
    const activated = await isShopActivationTriggered();
    return NextResponse.json({ target: config.shopActivationTarget, qualifyingCount, activated });
  } catch (error) {
    console.error("Admin shop activation GET error:", error);
    return NextResponse.json({ error: "Failed to load shop activation status" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await requireAdmin(request, "revenue:write");
    if (auth.response) return auth.response;
    const body = await request.json();
    const target = body.target ?? body.shopActivationTarget;
    if (typeof target !== "number" || !Number.isInteger(target) || target < 1) {
      return NextResponse.json({ error: "target must be a positive integer" }, { status: 400 });
    }
    await prisma.platformConfig.update({ where: { key: "default" }, data: { shopActivationTarget: target } });
    await logAdminAction({
      admin: auth.admin,
      action: "settings.update_shop_activation_target",
      targetType: "settings",
      targetId: "default",
      targetLabel: `Shop activation target: ${target}`,
      details: { target },
    });
    return NextResponse.json({ success: true, target });
  } catch (error) {
    console.error("Admin shop activation PUT error:", error);
    return NextResponse.json({ error: "Failed to update shop activation target" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAdmin(request, "revenue:write");
    if (auth.response) return auth.response;
    const result = await ensureShopActivation();
    await logAdminAction({
      admin: auth.admin,
      action: result.activated ? "settings.shop_activation_triggered" : "settings.shop_activation_checked",
      targetType: "settings",
      targetId: "default",
      targetLabel: result.activated ? "Shop activation triggered" : "Shop activation check",
      details: result,
    });
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error("Admin shop activation POST error:", error);
    return NextResponse.json({ error: "Failed to run shop activation check" }, { status: 500 });
  }
}
