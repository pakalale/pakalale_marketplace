import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { normalizeOrderStatus } from "@/lib/orderStatus";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    const shopParam = new URL(request.url).searchParams.get("shopId");
    if (!shopParam || !UUID_PATTERN.test(shopParam)) return NextResponse.json({ error: "shopId is required" }, { status: 400 });
    let shop = await prisma.shop.findUnique({ where: { id: shopParam } });
    if (!shop) shop = await prisma.shop.findFirst({ where: { ownerId: shopParam } });
    if (!shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    if (session.role !== "admin" && shop.ownerId !== session.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const cacheKey = `analytics:v7:${shop.id}`;
    const { getCached, setCache } = await import("@/lib/cache");
    const cached = getCached(cacheKey);
    if (cached) return NextResponse.json(cached);

    const [products, orders, recentOrderDocs, recentSaleDocs, shopViewsCount] = await Promise.all([
      prisma.product.findMany({ where: { shopId: shop.id }, select: { id: true, name: true, category: true, price: true, costPrice: true, stock: true, isAvailable: true, soldCount: true, views: true, rating: true, reviews: true } }),
      prisma.order.findMany({ where: { shopId: shop.id }, orderBy: { createdAt: "desc" }, include: { items: { include: { product: { select: { name: true, category: true, costPrice: true } } } }, customer: { select: { firstName: true, lastName: true } } } }),
      prisma.order.findMany({ where: { shopId: shop.id }, orderBy: { createdAt: "desc" }, take: 5, include: { items: { include: { product: { select: { name: true } } } }, customer: { select: { firstName: true, lastName: true } } } }),
      prisma.order.findMany({
        where: {
          shopId: shop.id,
          OR: [
            { status: "Completed" },
            { status: "Delivered", paymentMethod: "Cash" },
            { saleRecordedAt: { not: null } },
          ],
        },
        orderBy: [{ saleRecordedAt: "desc" }, { createdAt: "desc" }],
        take: 10,
        include: { items: { include: { product: { select: { name: true } } } }, customer: { select: { firstName: true, lastName: true } } },
      }),
      prisma.shopView.count({ where: { shopId: shop.id } }),
    ]);
    // Cash counts once the goods change hands (`delivered`). Airtel Money sits in
    // escrow until the customer confirms receipt (`completed`), so that is when
    // it becomes the shop's money.
    const completed = orders.filter((order) => {
      const status = normalizeOrderStatus(order.status);
      if (order.saleRecordedAt !== null) return true;
      if (status === "completed") return true;
      return status === "delivered" && order.paymentMethod !== "AirtelMoney";
    });
    const totalRevenue = completed.reduce((sum, order) => sum + Number(order.total), 0);
    // Profit compares what each item sold for with what the shop paid for it.
    // Items without a cost price are left out instead of counting as pure profit.
    const totalProfit = completed.reduce((sum, order) => {
      const orderProfit = order.items.reduce((itemSum, item) => {
        if (item.product.costPrice === null) return itemSum;
        return itemSum + (Number(item.unitPrice) - Number(item.product.costPrice)) * item.quantity;
      }, 0);
      return sum + orderProfit;
    }, 0);
    // Capital is the money currently tied up in stock on the shelves.
    const capital = products.reduce((sum, product) => {
      if (product.costPrice === null) return sum;
      return sum + Number(product.costPrice) * product.stock;
    }, 0);
    const totalProducts = products.length;
    const totalViews = products.reduce((sum, product) => sum + product.views, 0);
    const totalStock = products.reduce((sum, product) => sum + product.stock, 0);
    const orderStatusCounts: Record<string, number> = {};
    for (const order of orders) {
      const status = normalizeOrderStatus(order.status);
      orderStatusCounts[status] = (orderStatusCounts[status] || 0) + 1;
    }
    const avgOrderValue = completed.length ? Math.round(totalRevenue / completed.length) : 0;
    const conversionRate = totalViews > 0 ? Number(((completed.length / totalViews) * 100).toFixed(1)) : 0;
    const now = new Date();
    const lusakaCalendar = new Intl.DateTimeFormat("en-ZM", {
      timeZone: "Africa/Lusaka",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const lusakaDateParts = lusakaCalendar.formatToParts(now);
    const lusakaDate = Object.fromEntries(lusakaDateParts.map(({ type, value }) => [type, value]));
    const todayKey = `${lusakaDate.year}-${lusakaDate.month}-${lusakaDate.day}`;
    const calendarDayInLusaka = (date: Date) => {
      const parts = lusakaCalendar.formatToParts(date);
      const dayParts = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
      return `${dayParts.year}-${dayParts.month}-${dayParts.day}`;
    };
    const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
    const sales = completed.map((order) => ({ order, soldAt: order.saleRecordedAt || order.createdAt }));
    const todaySales = sales.filter(({ soldAt }) => calendarDayInLusaka(soldAt) === todayKey);
    const weekSales = sales.filter(({ soldAt }) => soldAt >= weekAgo);
    const firstOfSixMonths = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    const salesTrend = Array.from({ length: 6 }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
      const matching = sales.filter(({ soldAt }) => soldAt.getFullYear() === date.getFullYear() && soldAt.getMonth() === date.getMonth());
      return { month: `${date.getFullYear()}-${date.getMonth() + 1}`, label: date.toLocaleDateString("en-GB", { month: "short" }), revenue: matching.reduce((sum, sale) => sum + Number(sale.order.total), 0), count: matching.length };
    });
    const categoryMap = new Map<string, { revenue: number; units: number }>();
    for (const { order } of sales) for (const item of order.items) {
      const category = item.product.category || "Other";
      const current = categoryMap.get(category) || { revenue: 0, units: 0 };
      current.revenue += Number(item.unitPrice) * item.quantity;
      current.units += item.quantity;
      categoryMap.set(category, current);
    }
    const customers = new Map<string, { orders: number; spent: number; firstAt: Date }>();
    for (const { order, soldAt } of sales) {
      const entry = customers.get(order.customerId) || { orders: 0, spent: 0, firstAt: soldAt };
      entry.orders += 1;
      entry.spent += Number(order.total);
      if (soldAt < entry.firstAt) entry.firstAt = soldAt;
      customers.set(order.customerId, entry);
    }
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const [topProducts, topSelling] = [
      [...products].sort((a, b) => b.views - a.views).slice(0, 5),
      [...products].filter((product) => product.soldCount > 0).sort((a, b) => b.soldCount - a.soldCount).slice(0, 5),
    ];
    const result = {
      stats: {
        totalProducts,
        totalViews,
        totalOrders: orders.length,
        totalSales: completed.length,
        totalRevenue,
        totalProfit: Math.round(totalProfit * 100) / 100,
        capital: Math.round(capital * 100) / 100,
        avgOrderValue,
        conversionRate,
        totalStock,
        shopRating: shop.rating === null ? 0 : Number(shop.rating),
        shopReviews: shop.totalReviews,
        shopTotalViews: shopViewsCount,
        responseRate: Number(shop.responseRate),
        avgResponseTime: shop.avgResponseTime,
      },
      ordersByStatus: orderStatusCounts,
      recentOrders: recentOrderDocs.map((order) => ({
        id: order.id,
        customer: `${order.customer.firstName} ${order.customer.lastName}`.trim() || "Customer",
        products: order.items.map((item) => item.product.name).join(", ") || "Order",
        total: Number(order.total),
        status: normalizeOrderStatus(order.status),
        createdAt: order.createdAt,
      })),
      topProducts: topProducts.map((product) => ({ id: product.id, name: product.name, price: Number(product.price), views: product.views, stock: product.stock, rating: product.rating === null ? 0 : Number(product.rating), reviews: product.reviews })),
      recentSales: recentSaleDocs.map((order) => {
        const items = order.items.map((item) => ({ name: item.product.name || "Product", quantity: item.quantity, price: Number(item.unitPrice) }));
        return { id: order.id, customer: `${order.customer.firstName} ${order.customer.lastName}`.trim() || "Customer", items, units: items.reduce((sum, item) => sum + item.quantity, 0), total: Number(order.total), createdAt: order.saleRecordedAt || order.createdAt };
      }),
      salesSummary: {
        today: { count: todaySales.length, revenue: todaySales.reduce((sum, sale) => sum + Number(sale.order.total), 0) },
        week: { count: weekSales.length, revenue: weekSales.reduce((sum, sale) => sum + Number(sale.order.total), 0) },
      },
      topSellingProducts: topSelling.map((product) => ({ id: product.id, name: product.name, sold: product.soldCount, price: Number(product.price) })),
      salesTrend,
      salesByCategory: [...categoryMap.entries()].sort((a, b) => b[1].revenue - a[1].revenue).slice(0, 6).map(([category, value]) => ({ category, revenue: Math.round(value.revenue), units: value.units })),
      customers: { total: customers.size, repeat: [...customers.values()].filter((customer) => customer.orders > 1).length, newThisMonth: [...customers.values()].filter((customer) => customer.firstAt >= startOfMonth).length, avgSpend: customers.size ? Math.round(totalRevenue / customers.size) : 0 },
    };
    setCache(cacheKey, result, 60_000);
    return NextResponse.json(result);
  } catch (error) {
    console.error("Analytics GET error:", error);
    return NextResponse.json({ error: "Failed to fetch analytics" }, { status: 500 });
  }
}
