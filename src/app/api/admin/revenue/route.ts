import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logAdminAction, requireAdmin } from "@/lib/adminAuth";
import { classifyOrderTransaction, getPlatformRates } from "@/lib/adminTransactions";
import { csvNextResponse } from "@/lib/csvExport";

function apiOrderStatus(value: string) {
  return value.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();
}

function dateRange(from: string | null, to: string | null): Prisma.DateTimeFilter | undefined {
  if (!from && !to) return undefined;
  const range: Prisma.DateTimeFilter = {};
  if (from) {
    const parsed = new Date(from);
    if (!Number.isNaN(parsed.getTime())) range.gte = parsed;
  }
  if (to) {
    const parsed = new Date(to);
    if (!Number.isNaN(parsed.getTime())) {
      parsed.setHours(23, 59, 59, 999);
      range.lte = parsed;
    }
  }
  return range;
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdmin(request, "revenue:read");
    if (auth.response) return auth.response;
    const { searchParams } = new URL(request.url);
    const dateFrom = searchParams.get("dateFrom");
    const dateTo = searchParams.get("dateTo");
    const period = searchParams.get("period") || "monthly";
    const categoryFilter = searchParams.get("category") || "all";
    const format = searchParams.get("format");
    const rates = await getPlatformRates();
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfYear = new Date(now.getFullYear(), 0, 1);
    const where: Prisma.OrderWhereInput = {};
    const range = dateRange(dateFrom, dateTo);
    if (range) where.createdAt = range;
    const rawOrders = await prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        shop: { select: { name: true, locationId: true, location: { select: { slug: true } } } },
        items: { include: { product: { select: { name: true, category: true } } } },
        escrow: true,
      },
    });

    let totalPlatformRevenue = 0;
    let totalGmv = 0;
    let todayRevenue = 0;
    let weekRevenue = 0;
    let monthRevenue = 0;
    let annualRevenue = 0;
    let pendingRevenue = 0;
    let refundsAndAdjustments = 0;
    let outstandingSellerPayouts = 0;
    let currentPeriodRev = 0;
    let previousPeriodRev = 0;
    const currentStart = period === "daily" ? startOfToday : period === "weekly" ? startOfWeek : period === "annual" ? startOfYear : startOfMonth;
    const prevSpanMs = Math.max(86_400_000, now.getTime() - currentStart.getTime());
    const prevStart = new Date(currentStart.getTime() - prevSpanMs);
    const byShop = new Map<string, { shopId: string; shopName: string; orders: number; gmv: number; commission: number; payouts: number }>();
    const byCategory = new Map<string, { category: string; orders: number; revenue: number; commission: number }>();
    const byLocation = new Map<string, { location: string; orders: number; gmv: number; commission: number }>();
    const byMethod = new Map<string, { method: string; orders: number; gmv: number; commission: number }>();
    const trend = new Map<string, { label: string; revenue: number; gmv: number; commission: number }>();
    const records: Array<Record<string, unknown>> = [];

    for (const order of rawOrders) {
      const financeOrder = {
        status: apiOrderStatus(order.status),
        paymentStatus: order.paymentStatus?.toLowerCase(),
        paymentMethod: order.paymentMethod === "AirtelMoney" ? "airtel_money" : "cash",
        total: Number(order.total),
        subtotal: Number(order.subtotal),
        deliveryFee: Number(order.deliveryFee),
        commissionAmount: order.commissionAmount === null ? undefined : Number(order.commissionAmount),
        commissionRate: order.commissionRate === null ? undefined : Number(order.commissionRate),
        escrow: order.escrow ? {
          status: order.escrow.status.toLowerCase(),
          amount: Number(order.escrow.amount),
          goodsAmount: Number(order.escrow.goodsAmount),
          deliveryFee: Number(order.escrow.deliveryFee),
          shopPayout: order.escrow.shopPayout === null ? undefined : Number(order.escrow.shopPayout),
          courierPayout: order.escrow.courierPayout === null ? undefined : Number(order.escrow.courierPayout),
        } : undefined,
      };
      const classification = classifyOrderTransaction(financeOrder, rates.commissionRate);
      const shopName = order.shop.name || "Shop";
      const locationName = order.locationSlug || order.shop.location?.slug || order.shop.locationId || "Unassigned";
      const primaryCategory = order.items[0]?.product.category || "General";
      if (categoryFilter !== "all" && primaryCategory !== categoryFilter) continue;
      const date = order.createdAt;

      if (classification.txStatus === "successful") {
        totalPlatformRevenue += classification.commission;
        totalGmv += classification.totalAmount;
        if (date >= startOfToday) todayRevenue += classification.commission;
        if (date >= startOfWeek) weekRevenue += classification.commission;
        if (date >= startOfMonth) monthRevenue += classification.commission;
        if (date >= startOfYear) annualRevenue += classification.commission;
        if (date >= currentStart) currentPeriodRev += classification.commission;
        else if (date >= prevStart && date < currentStart) previousPeriodRev += classification.commission;
        const shopEntry = byShop.get(order.shopId) || { shopId: order.shopId, shopName, orders: 0, gmv: 0, commission: 0, payouts: 0 };
        shopEntry.orders += 1;
        shopEntry.gmv += classification.totalAmount;
        shopEntry.commission += classification.commission;
        shopEntry.payouts += classification.shopPayout;
        byShop.set(order.shopId, shopEntry);
        const categoryEntry = byCategory.get(primaryCategory) || { category: primaryCategory, orders: 0, revenue: 0, commission: 0 };
        categoryEntry.orders += 1;
        categoryEntry.revenue += classification.totalAmount;
        categoryEntry.commission += classification.commission;
        byCategory.set(primaryCategory, categoryEntry);
        const locationEntry = byLocation.get(locationName) || { location: locationName, orders: 0, gmv: 0, commission: 0 };
        locationEntry.orders += 1;
        locationEntry.gmv += classification.totalAmount;
        locationEntry.commission += classification.commission;
        byLocation.set(locationName, locationEntry);
        const methodEntry = byMethod.get(classification.paymentMethod) || { method: classification.paymentMethod, orders: 0, gmv: 0, commission: 0 };
        methodEntry.orders += 1;
        methodEntry.gmv += classification.totalAmount;
        methodEntry.commission += classification.commission;
        byMethod.set(classification.paymentMethod, methodEntry);
      } else if (classification.txStatus === "pending") {
        pendingRevenue += classification.commission;
        if (order.escrow?.status === "Held") outstandingSellerPayouts += classification.shopPayout;
      } else if (classification.txStatus === "refunded") {
        refundsAndAdjustments += classification.totalAmount;
      }

      const bucketKey = period === "daily" ? date.toISOString().slice(0, 10) : period === "annual" ? String(date.getFullYear()) : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      const bucketLabel = period === "daily" ? date.toLocaleDateString("en-US", { month: "short", day: "numeric" }) : period === "annual" ? String(date.getFullYear()) : date.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
      const bucket = trend.get(bucketKey) || { label: bucketLabel, revenue: 0, gmv: 0, commission: 0 };
      if (classification.txStatus === "successful") {
        bucket.revenue += classification.commission;
        bucket.commission += classification.commission;
        bucket.gmv += classification.totalAmount;
      }
      trend.set(bucketKey, bucket);
      const id = order.id;
      records.push({
        id,
        reference: order.escrow?.reference || `REV-${id.slice(-6).toUpperCase()}`,
        shopName,
        category: primaryCategory,
        location: locationName,
        paymentMethod: classification.paymentMethod,
        grossAmount: classification.totalAmount,
        commission: classification.commission,
        shopPayout: classification.shopPayout,
        status: classification.txStatus,
        createdAt: date,
      });
    }

    if (format === "csv") {
      return csvNextResponse(
        `pakalale-revenue-${new Date().toISOString().slice(0, 10)}.csv`,
        ["Reference", "Shop", "Category", "Location", "Payment Method", "Gross (ZMW)", "Commission (ZMW)", "Shop Payout (ZMW)", "Status", "Date"],
        records.map((record) => [record.reference, record.shopName, record.category, record.location, record.paymentMethod, record.grossAmount, record.commission, record.shopPayout, record.status, new Date(record.createdAt as Date).toISOString()]),
      );
    }
    const round2 = (value: number) => Math.round(value * 100) / 100;
    const growthPct = previousPeriodRev > 0 ? Math.round(((currentPeriodRev - previousPeriodRev) / previousPeriodRev) * 1000) / 10 : currentPeriodRev > 0 ? 100 : 0;
    return NextResponse.json({
      config: rates,
      summary: {
        totalPlatformRevenue: round2(totalPlatformRevenue),
        totalCommissionsEarned: round2(totalPlatformRevenue),
        totalGmv: round2(totalGmv),
        todayRevenue: round2(todayRevenue),
        weekRevenue: round2(weekRevenue),
        monthRevenue: round2(monthRevenue),
        annualRevenue: round2(annualRevenue),
        pendingRevenue: round2(pendingRevenue),
        refundsAndAdjustments: round2(refundsAndAdjustments),
        outstandingSellerPayouts: round2(outstandingSellerPayouts),
        currentPeriodRevenue: round2(currentPeriodRev),
        previousPeriodRevenue: round2(previousPeriodRev),
        growthPct,
      },
      trend: [...trend.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-12).map(([, value]) => ({ label: value.label, revenue: round2(value.revenue), gmv: round2(value.gmv) })),
      byShop: [...byShop.values()].sort((a, b) => b.commission - a.commission).slice(0, 10).map((value) => ({ ...value, gmv: round2(value.gmv), commission: round2(value.commission), payouts: round2(value.payouts) })),
      byCategory: [...byCategory.values()].sort((a, b) => b.commission - a.commission).map((value) => ({ ...value, revenue: round2(value.revenue), commission: round2(value.commission) })),
      byLocation: [...byLocation.values()].sort((a, b) => b.commission - a.commission).map((value) => ({ ...value, gmv: round2(value.gmv), commission: round2(value.commission) })),
      byPaymentMethod: [...byMethod.values()].sort((a, b) => b.gmv - a.gmv).map((value) => ({ ...value, gmv: round2(value.gmv), commission: round2(value.commission) })),
      records: records.slice(0, 100),
    });
  } catch (error) {
    console.error("Admin revenue GET error:", error);
    return NextResponse.json({ error: "Failed to load revenue report" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await requireAdmin(request, "revenue:write");
    if (auth.response) return auth.response;
    const body = await request.json();
    const commissionRate = Number(body.commissionRate);
    const serviceFeeFlat = body.serviceFeeFlat === undefined ? undefined : Number(body.serviceFeeFlat);
    if (!Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 0.5 || (serviceFeeFlat !== undefined && (!Number.isFinite(serviceFeeFlat) || serviceFeeFlat < 0))) {
      return NextResponse.json({ error: "Commission rate must be between 0% and 50%, and service fee must be nonnegative" }, { status: 400 });
    }
    const updated = await prisma.platformConfig.upsert({
      where: { key: "default" },
      create: { key: "default", commissionRate, serviceFeeFlat: serviceFeeFlat ?? 0, updatedById: auth.admin.id },
      update: { commissionRate, ...(serviceFeeFlat === undefined ? {} : { serviceFeeFlat }), updatedById: auth.admin.id },
    });
    await logAdminAction({
      admin: auth.admin,
      action: "settings.update_commission",
      targetType: "settings",
      targetId: "default",
      targetLabel: `Commission ${(commissionRate * 100).toFixed(1)}%`,
      details: { commissionRate, serviceFeeFlat: Number(updated.serviceFeeFlat) },
    });
    return NextResponse.json({ success: true, config: { ...updated, commissionRate: Number(updated.commissionRate), serviceFeeFlat: Number(updated.serviceFeeFlat) } });
  } catch (error) {
    console.error("Admin revenue PUT error:", error);
    return NextResponse.json({ error: "Failed to update revenue settings" }, { status: 500 });
  }
}
