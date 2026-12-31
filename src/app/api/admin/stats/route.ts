import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/adminAuth";
import { classifyOrderTransaction, getPlatformRates } from "@/lib/adminTransactions";

 type TrendPeriod = "daily" | "weekly" | "monthly" | "yearly";

function buildBuckets(period: TrendPeriod) {
  const now = new Date();
  const buckets: Array<{ label: string; start: Date; end: Date }> = [];
  if (period === "daily") {
    for (let index = 13; index >= 0; index -= 1) {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - index);
      buckets.push({ label: start.toLocaleDateString("en-US", { month: "short", day: "numeric" }), start, end: new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1) });
    }
  } else if (period === "weekly") {
    for (let index = 7; index >= 0; index -= 1) {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - index * 7 - 6);
      buckets.push({ label: start.toLocaleDateString("en-US", { month: "short", day: "numeric" }), start, end: new Date(now.getFullYear(), now.getMonth(), now.getDate() - index * 7 + 1) });
    }
  } else if (period === "yearly") {
    for (let index = 4; index >= 0; index -= 1) {
      const year = now.getFullYear() - index;
      buckets.push({ label: String(year), start: new Date(year, 0, 1), end: new Date(year + 1, 0, 1) });
    }
  } else {
    for (let index = 11; index >= 0; index -= 1) {
      const start = new Date(now.getFullYear(), now.getMonth() - index, 1);
      buckets.push({ label: start.toLocaleDateString("en-US", { month: "short" }), start, end: new Date(start.getFullYear(), start.getMonth() + 1, 1) });
    }
  }
  return buckets;
}

function financeData(order: {
  status: string;
  paymentStatus: string | null;
  paymentMethod: string;
  total: { toString(): string };
  subtotal: { toString(): string };
  deliveryFee: { toString(): string };
  commissionAmount: { toString(): string } | null;
  commissionRate: { toString(): string } | null;
  escrow: null | { status: string; amount: { toString(): string }; goodsAmount: { toString(): string }; deliveryFee: { toString(): string }; shopPayout: { toString(): string } | null; courierPayout: { toString(): string } | null };
}, rate: number) {
  const orderStatus = order.status.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();
  return classifyOrderTransaction({
    status: orderStatus,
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
  }, rate);
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdmin(request, "dashboard:read");
    if (auth.response) return auth.response;
    const { searchParams } = new URL(request.url);
    const requestedPeriod = searchParams.get("period");
    const period: TrendPeriod = requestedPeriod === "daily" || requestedPeriod === "weekly" || requestedPeriod === "yearly" ? requestedPeriod : "monthly";
    const rates = await getPlatformRates();

    const [totalUsers, suspendedUsers, totalShops, totalProducts, totalChats, totalMessages, pendingShops, verifiedShops, rejectedShops, suspendedShops, usersByRole, recentUsers, recentShops, orders, topShops, popularProducts, recentLogs, userDates, shopDates] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { status: "Suspended" } }),
      prisma.shop.count(),
      prisma.product.count(),
      prisma.chat.count({ where: { isActive: true } }),
      prisma.message.count(),
      prisma.shop.count({ where: { status: "Pending" } }),
      prisma.shop.count({ where: { status: "Verified" } }),
      prisma.shop.count({ where: { status: "Rejected" } }),
      prisma.shop.count({ where: { status: "Suspended" } }),
      prisma.user.groupBy({ by: ["role"], _count: { _all: true } }),
      prisma.user.findMany({ orderBy: { createdAt: "desc" }, take: 5, select: { id: true, firstName: true, lastName: true, email: true, role: true, status: true, createdAt: true } }),
      prisma.shop.findMany({ orderBy: { createdAt: "desc" }, take: 6, select: { id: true, name: true, status: true, ownerId: true, locationId: true, createdAt: true, location: { select: { slug: true } } } }),
      prisma.order.findMany({ orderBy: { createdAt: "desc" }, include: { customer: { select: { firstName: true, lastName: true } }, shop: { select: { name: true } }, escrow: true } }),
      prisma.shop.findMany({ where: { status: "Verified" }, orderBy: [{ totalRevenue: "desc" }, { totalSales: "desc" }, { ratingScore: { sort: "desc", nulls: "last" } }], take: 5, select: { id: true, name: true, locationId: true, totalSales: true, totalRevenue: true, rating: true, totalReviews: true, profileImageUrl: true, location: { select: { slug: true } } } }),
      prisma.product.findMany({ where: { isAvailable: true }, orderBy: [{ soldCount: "desc" }, { views: "desc" }], take: 5, select: { id: true, name: true, category: true, price: true, soldCount: true, views: true, imagesUrl: true, shop: { select: { name: true } } } }),
      prisma.adminLog.findMany({ orderBy: { createdAt: "desc" }, take: 8 }),
      prisma.user.findMany({ select: { createdAt: true } }),
      prisma.shop.findMany({ select: { createdAt: true, status: true } }),
    ]);

    const roleMap: Record<string, number> = {};
    usersByRole.forEach((row) => {
      const role = row.role === "ShopOwner" ? "shop_owner" : row.role.toLowerCase();
      roleMap[role] = row._count._all;
    });
    let successfulTransactions = 0;
    let pendingTransactions = 0;
    let failedTransactions = 0;
    let refundedTransactions = 0;
    let totalGmv = 0;
    let totalPlatformRevenue = 0;
    const classifiedOrders = orders.map((order) => {
      const classification = financeData(order, rates.commissionRate);
      if (classification.txStatus === "successful") {
        successfulTransactions += 1;
        totalGmv += classification.totalAmount;
        totalPlatformRevenue += classification.commission;
      } else if (classification.txStatus === "pending") pendingTransactions += 1;
      else if (classification.txStatus === "failed") failedTransactions += 1;
      else if (classification.txStatus === "refunded") refundedTransactions += 1;
      return { order, classification };
    });

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const weekStart = new Date(todayStart);
    weekStart.setDate(weekStart.getDate() - 6);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const transactionPeriods = {
      today: { count: 0, amount: 0 },
      last7Days: { count: 0, amount: 0 },
      thisMonth: { count: 0, amount: 0 },
    };

    for (const { order, classification } of classifiedOrders) {
      const createdAt = new Date(order.createdAt);
      if (createdAt > now) continue;
      if (createdAt >= todayStart) {
        transactionPeriods.today.count += 1;
        transactionPeriods.today.amount += classification.totalAmount;
      }
      if (createdAt >= weekStart) {
        transactionPeriods.last7Days.count += 1;
        transactionPeriods.last7Days.amount += classification.totalAmount;
      }
      if (createdAt >= monthStart) {
        transactionPeriods.thisMonth.count += 1;
        transactionPeriods.thisMonth.amount += classification.totalAmount;
      }
    }

    for (const periodTotals of Object.values(transactionPeriods)) {
      periodTotals.amount = Math.round(periodTotals.amount * 100) / 100;
    }

    const buckets = buildBuckets(period);
    const trends = buckets.map((bucket) => {
      let revenue = 0;
      let gmv = 0;
      let transactions = 0;
      let newUsers = 0;
      let newShops = 0;
      for (const { order, classification } of classifiedOrders) {
        if (order.createdAt >= bucket.start && order.createdAt < bucket.end) {
          transactions += 1;
          if (classification.txStatus === "successful") { revenue += classification.commission; gmv += classification.totalAmount; }
        }
      }
      userDates.forEach((user) => { if (user.createdAt >= bucket.start && user.createdAt < bucket.end) newUsers += 1; });
      shopDates.forEach((shop) => { if (shop.createdAt >= bucket.start && shop.createdAt < bucket.end) newShops += 1; });
      return { label: bucket.label, revenue: Math.round(revenue * 100) / 100, gmv: Math.round(gmv * 100) / 100, transactions, newUsers, newShops };
    });

    return NextResponse.json({
      totalUsers,
      activeUsers: totalUsers - suspendedUsers,
      suspendedUsers,
      totalShops,
      totalProducts,
      totalChats,
      totalMessages,
      pendingShops,
      verifiedShops,
      rejectedShops,
      suspendedShops,
      customers: roleMap.customer || 0,
      shopOwners: roleMap.shop_owner || 0,
      admins: roleMap.admin || 0,
      totalTransactions: orders.length,
      transactionPeriods,
      successfulTransactions,
      pendingTransactions,
      failedTransactions,
      refundedTransactions,
      totalGmv: Math.round(totalGmv * 100) / 100,
      totalPlatformRevenue: Math.round(totalPlatformRevenue * 100) / 100,
      commissionRate: rates.commissionRate,
      period,
      trends,
      topShops: topShops.map((shop) => ({ id: shop.id, name: shop.name, locationId: shop.location?.slug || shop.locationId || "", totalSales: shop.totalSales, totalRevenue: Number(shop.totalRevenue), rating: shop.rating === null ? 0 : Number(shop.rating), totalReviews: shop.totalReviews, profileImage: shop.profileImageUrl || "" })),
      popularProducts: popularProducts.map((product) => ({ id: product.id, name: product.name, category: product.category, price: Number(product.price), soldCount: product.soldCount, views: product.views, shopName: product.shop.name, image: product.imagesUrl[0] || "" })),
      recentTransactions: classifiedOrders.slice(0, 6).map(({ order, classification }) => ({
        id: order.id,
        reference: order.escrow?.reference || `ORD-${order.id.slice(-6).toUpperCase()}`,
        buyerName: `${order.customer.firstName} ${order.customer.lastName}`.trim() || "Customer",
        shopName: order.shop.name,
        amount: classification.totalAmount,
        commission: classification.commission,
        paymentMethod: classification.paymentMethod,
        status: classification.txStatus,
        orderStatus: order.status.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase(),
        createdAt: order.createdAt,
      })),
      recentUsers: recentUsers.map((user) => ({ id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email, role: user.role === "ShopOwner" ? "shop_owner" : user.role.toLowerCase(), status: user.status.toLowerCase(), createdAt: user.createdAt })),
      recentShops: recentShops.map((shop) => ({ id: shop.id, name: shop.name, status: shop.status.toLowerCase(), locationId: shop.location?.slug || shop.locationId || "", ownerId: shop.ownerId, createdAt: shop.createdAt })),
      recentActivities: recentLogs.map((log) => ({ id: log.id, adminName: log.adminName, adminRole: log.adminRole, action: log.action, targetType: log.targetType.toLowerCase(), targetLabel: log.targetLabel || "", createdAt: log.createdAt })),
    });
  } catch (error) {
    console.error("Admin stats error:", error);
    return NextResponse.json({ error: "Failed to fetch stats" }, { status: 500 });
  }
}
