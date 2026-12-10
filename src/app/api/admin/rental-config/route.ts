import { NextRequest, NextResponse } from "next/server";
import { requireAdmin, logAdminAction } from "@/lib/adminAuth";
import { getPlatformConfig, getRevenueConfiguration, countQualifyingShops, isShopActivationTriggered, DEFAULT_REVENUE_CONFIGURATION } from "@/lib/monetisation";
import { prisma } from "@/lib/prisma";

function parseNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function parseIntParam(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isInteger(Number(value))) return Number(value);
  return null;
}

function parseBool(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  return null;
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdmin(request, "revenue:read");
    if (auth.response) return auth.response;
    const [platformConfig, revenueConfiguration] = await Promise.all([getPlatformConfig(), getRevenueConfiguration()]);
    const qualifyingCount = await countQualifyingShops();
    const activated = await isShopActivationTriggered();
    return NextResponse.json({
      platformConfig,
      revenueConfiguration,
      shopActivation: { target: platformConfig.shopActivationTarget, qualifyingCount, activated },
    });
  } catch (error) {
    console.error("Admin rental config GET error:", error);
    return NextResponse.json({ error: "Failed to load rental configuration" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await requireAdmin(request, "revenue:write");
    if (auth.response) return auth.response;
    const body = await request.json();

    // Revenue modules: shop commission, customer commission, delivery commission, shop rental.
    const revenueUpdate: Record<string, unknown> = {};
    if (body.shopCommissionEnabled !== undefined) {
      const value = parseBool(body.shopCommissionEnabled);
      if (value === null) return NextResponse.json({ error: "shopCommissionEnabled must be a boolean" }, { status: 400 });
      revenueUpdate.shopCommissionEnabled = value;
    }
    if (body.shopCommissionRate !== undefined) {
      const value = parseNumber(body.shopCommissionRate);
      if (value === null || value < 0 || value > 1) return NextResponse.json({ error: "shopCommissionRate must be between 0 and 1" }, { status: 400 });
      revenueUpdate.shopCommissionRate = value;
    }
    if (body.customerCommissionEnabled !== undefined) {
      const value = parseBool(body.customerCommissionEnabled);
      if (value === null) return NextResponse.json({ error: "customerCommissionEnabled must be a boolean" }, { status: 400 });
      revenueUpdate.customerCommissionEnabled = value;
    }
    if (body.customerCommissionRate !== undefined) {
      const value = parseNumber(body.customerCommissionRate);
      if (value === null || value < 0 || value > 1) return NextResponse.json({ error: "customerCommissionRate must be between 0 and 1" }, { status: 400 });
      revenueUpdate.customerCommissionRate = value;
    }
    if (body.deliveryCommissionEnabled !== undefined) {
      const value = parseBool(body.deliveryCommissionEnabled);
      if (value === null) return NextResponse.json({ error: "deliveryCommissionEnabled must be a boolean" }, { status: 400 });
      revenueUpdate.deliveryCommissionEnabled = value;
    }
    if (body.deliveryCommissionRate !== undefined) {
      const value = parseNumber(body.deliveryCommissionRate);
      if (value === null || value < 0 || value > 1) return NextResponse.json({ error: "deliveryCommissionRate must be between 0 and 1" }, { status: 400 });
      revenueUpdate.deliveryCommissionRate = value;
    }
    if (body.shopRentalEnabled !== undefined) {
      const value = parseBool(body.shopRentalEnabled);
      if (value === null) return NextResponse.json({ error: "shopRentalEnabled must be a boolean" }, { status: 400 });
      revenueUpdate.shopRentalEnabled = value;
    }
    if (body.rentalPrice !== undefined) {
      const value = parseNumber(body.rentalPrice);
      if (value === null || value < 0) return NextResponse.json({ error: "rentalPrice must be a nonnegative number" }, { status: 400 });
      revenueUpdate.rentalPrice = value;
    }
    if (body.rentalBillingPeriodDays !== undefined) {
      const value = parseIntParam(body.rentalBillingPeriodDays);
      if (value === null || value < 1 || value > 365) return NextResponse.json({ error: "rentalBillingPeriodDays must be between 1 and 365" }, { status: 400 });
      revenueUpdate.rentalBillingPeriodDays = value;
    }

    // Platform config: shop activation target and notice period.
    const platformUpdate: Record<string, unknown> = {};
    if (body.shopActivationTarget !== undefined) {
      const value = parseIntParam(body.shopActivationTarget);
      if (value === null || value < 1) return NextResponse.json({ error: "shopActivationTarget must be a positive integer" }, { status: 400 });
      platformUpdate.shopActivationTarget = value;
    }
    if (body.noticePeriodDays !== undefined) {
      const value = parseIntParam(body.noticePeriodDays);
      if (value === null || value < 0 || value > 365) return NextResponse.json({ error: "noticePeriodDays must be between 0 and 365" }, { status: 400 });
      platformUpdate.noticePeriodDays = value;
    }

    await prisma.revenueConfiguration.upsert({
      where: { key: "default" },
      create: {
        key: "default",
        ...DEFAULT_REVENUE_CONFIGURATION,
        ...revenueUpdate,
      },
      update: revenueUpdate,
    });
    if (platformUpdate.shopActivationTarget !== undefined || platformUpdate.noticePeriodDays !== undefined) {
      await prisma.platformConfig.update({
        where: { key: "default" },
        data: {
          ...(platformUpdate.shopActivationTarget !== undefined ? { shopActivationTarget: platformUpdate.shopActivationTarget as number } : {}),
          ...(platformUpdate.noticePeriodDays !== undefined ? { noticePeriodDays: platformUpdate.noticePeriodDays as number } : {}),
        },
      });
    }
    await logAdminAction({
      admin: auth.admin,
      action: "settings.update_revenue_configuration",
      targetType: "settings",
      targetId: "default",
      targetLabel: "Revenue configuration",
      details: revenueUpdate,
    });
    const [platformConfig, revenueConfiguration] = await Promise.all([getPlatformConfig(), getRevenueConfiguration()]);
    return NextResponse.json({ success: true, platformConfig, revenueConfiguration });
  } catch (error) {
    console.error("Admin rental config PUT error:", error);
    return NextResponse.json({ error: "Failed to update rental configuration" }, { status: 500 });
  }
}
