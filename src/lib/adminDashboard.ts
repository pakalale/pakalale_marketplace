import { prisma } from "@/lib/prisma";
import { LIVE_SHOP } from "@/lib/discover";
import { MARKET_WHERE } from "@/lib/markets";
import { hasSentDocuments } from "@/lib/shopVerification";
import { lusakaMidnight } from "@/lib/shopHome";
import { lusakaNow } from "@/lib/openingHours";
import { shortOrderId } from "@/lib/format";
import { NO_REPLY_MINUTES } from "@/lib/adminOrders";
import { expireUnconfirmed } from "@/lib/orderFlow";

const DAY = 86_400_000;

function change(now: number, before: number): number | null {
  if (before <= 0) return null;
  return Math.round(((now - before) / before) * 100);
}

/** What needs the team today, and how the platform is doing. Every number is counted, none estimated. */
export async function adminDashboard() {
  await expireUnconfirmed();
  const now = new Date();
  const today = lusakaMidnight(now);
  const yesterday = new Date(today.getTime() - DAY);
  const sinceMidnight = now.getTime() - today.getTime();
  const endOfToday = new Date(today.getTime() + DAY);
  const week = new Date(now.getTime() - 7 * DAY);
  const twoWeeks = new Date(now.getTime() - 14 * DAY);
  const chartFrom = new Date(today.getTime() - 13 * DAY);

  const [
    pending,
    reportsOpen,
    reportsUrgent,
    disputesOpen,
    disputesDue,
    noReply,
    ordersToday,
    ordersYesterday,
    newShops,
    buyersNow,
    buyersBefore,
    chartOrders,
    markets,
    marketOrders,
  ] = await Promise.all([
    prisma.shop.findMany({
      where: { status: "Pending" },
      select: { id: true, verificationDocuments: true, verificationHistory: { where: { action: "Submitted" }, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } } },
    }),
    prisma.report.count({ where: { kind: "Report", status: "Open" } }),
    prisma.report.count({ where: { kind: "Report", status: "Open", isUrgent: true } }),
    prisma.report.count({ where: { kind: "Dispute", status: "Open" } }),
    prisma.report.count({ where: { kind: "Dispute", status: "Open", replyDueAt: { lt: endOfToday } } }),
    prisma.order.findMany({ where: { status: "OrderPlaced", createdAt: { lte: new Date(now.getTime() - NO_REPLY_MINUTES * 60_000) } }, select: { createdAt: true }, orderBy: { createdAt: "asc" } }),
    prisma.order.aggregate({ where: { createdAt: { gte: today }, status: { not: "Cancelled" } }, _count: { _all: true }, _sum: { total: true } }),
    // Yesterday up to this time of day, so "so far" compares like with like.
    prisma.order.count({ where: { createdAt: { gte: yesterday, lt: new Date(yesterday.getTime() + sinceMidnight) }, status: { not: "Cancelled" } } }),
    prisma.shop.count({ where: { createdAt: { gte: week } } }),
    prisma.order.findMany({ where: { createdAt: { gte: week } }, distinct: ["customerId"], select: { customerId: true } }),
    prisma.order.findMany({ where: { createdAt: { gte: twoWeeks, lt: week } }, distinct: ["customerId"], select: { customerId: true } }),
    prisma.order.findMany({ where: { createdAt: { gte: chartFrom }, status: { not: "Cancelled" } }, select: { createdAt: true } }),
    prisma.location.findMany({ where: MARKET_WHERE, select: { id: true, name: true, shops: { where: LIVE_SHOP, select: { id: true } } }, orderBy: { name: "asc" } }),
    prisma.order.findMany({ where: { createdAt: { gte: today }, status: { not: "Cancelled" } }, select: { total: true, shop: { select: { locationId: true } } } }),
  ]);

  const toVerify = pending.filter((s) => hasSentDocuments(s.verificationDocuments));
  const oldestSent = toVerify.map((s) => s.verificationHistory[0]?.createdAt).filter((d): d is Date => Boolean(d)).sort((a, b) => a.getTime() - b.getTime())[0] ?? null;

  // Orders per day for the last 14 Lusaka days, today last.
  const days = Array.from({ length: 14 }, (_, i) => lusakaNow(new Date(chartFrom.getTime() + i * DAY + 12 * 3_600_000)).date);
  const perDay = new Map(days.map((d) => [d, 0]));
  for (const o of chartOrders) {
    const d = lusakaNow(o.createdAt).date;
    if (perDay.has(d)) perDay.set(d, perDay.get(d)! + 1);
  }

  const byMarket = new Map<string, { orders: number; value: number }>();
  for (const o of marketOrders) {
    const id = o.shop.locationId;
    if (!id) continue;
    const m = byMarket.get(id) ?? { orders: 0, value: 0 };
    m.orders += 1;
    m.value += Number(o.total);
    byMarket.set(id, m);
  }
  const marketRows = markets
    .map((m) => ({ id: m.id, name: m.name, shops: m.shops.length, orders: byMarket.get(m.id)?.orders ?? 0, value: byMarket.get(m.id)?.value ?? 0 }))
    .sort((a, b) => b.value - a.value || b.shops - a.shops || a.name.localeCompare(b.name));

  return {
    queues: {
      verify: { count: toVerify.length, oldestSince: oldestSent?.toISOString() ?? null },
      reports: { count: reportsOpen, urgent: reportsUrgent },
      disputes: { count: disputesOpen, dueToday: disputesDue },
      noReply: { count: noReply.length, oldestMinutes: noReply[0] ? Math.floor((now.getTime() - noReply[0].createdAt.getTime()) / 60_000) : null },
    },
    stats: {
      ordersToday: ordersToday._count._all,
      ordersChange: change(ordersToday._count._all, ordersYesterday),
      valueToday: Number(ordersToday._sum.total ?? 0),
      newShops: newShops,
      buyers: buyersNow.length,
      buyersChange: change(buyersNow.length, buyersBefore.length),
    },
    perDay: days.map((d) => ({ date: d, count: perDay.get(d) ?? 0 })),
    activity: await latestActivity(),
    markets: marketRows,
  };
}

/** The last things that happened that the team may act on. */
async function latestActivity() {
  const [shops, submitted, reports] = await Promise.all([
    prisma.shop.findMany({ orderBy: { createdAt: "desc" }, take: 6, select: { id: true, name: true, createdAt: true, location: { select: { name: true } } } }),
    prisma.shopVerificationHistory.findMany({ where: { action: "Submitted" }, orderBy: { createdAt: "desc" }, take: 6, select: { createdAt: true, shop: { select: { id: true, name: true } } } }),
    prisma.report.findMany({
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { id: true, kind: true, reason: true, createdAt: true, orderId: true, reporter: { select: { firstName: true, lastName: true } }, shop: { select: { name: true } } },
    }),
  ]);
  const items = [
    ...shops.map((s) => ({ id: `shop-${s.id}`, who: s.name, text: s.location ? `${s.name} opened a shop at ${s.location.name}` : `${s.name} opened a shop`, at: s.createdAt })),
    ...submitted.map((h, i) => ({ id: `ver-${h.shop.id}-${i}`, who: h.shop.name, text: `${h.shop.name} sent photos to be verified`, at: h.createdAt })),
    ...reports.map((r) => {
      const who = `${r.reporter.firstName} ${r.reporter.lastName}`.trim() || "Someone";
      const text = r.reason.startsWith("contact_")
        ? `${who} messaged Pakalale Help`
        : r.kind === "Dispute"
          ? `${who} opened a dispute${r.orderId ? ` on ${shortOrderId(r.orderId)}` : ""}`
          : `${who} reported ${r.orderId ? `order ${shortOrderId(r.orderId)}` : "a problem"}${r.shop ? ` at ${r.shop.name}` : ""}`;
      return { id: `rep-${r.id}`, who, text, at: r.createdAt };
    }),
  ];
  return items
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, 6)
    .map((i) => ({ ...i, at: i.at.toISOString() }));
}
