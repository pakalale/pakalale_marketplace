import { prisma } from "@/lib/prisma";
import { expireUnconfirmed } from "@/lib/orderFlow";
import { lusakaNow, readShopWeek, shopStatus, type HoursStatus } from "@/lib/openingHours";
import { verifyStateOf } from "@/lib/shopVerification";
import { getMessageReplyPreview } from "@/lib/chat";
import { formatMoney } from "@/lib/format";
import { unreadChatCount } from "@/lib/unreadCounts";
import { marketTrending, type TrendRow } from "@/lib/shopTrending";

/**
 * The shop owner's home (Phase 5a): today's numbers, what needs them now,
 * how far setup is, and how the last post did. Read-only; every figure comes
 * from rows the shop already has (orders, walk-in sales, views, chats).
 */

const DAY = 86_400_000;
// Lusaka has no daylight saving: midnight there is always 22:00 UTC.
export function lusakaMidnight(now = new Date()) {
  return new Date(`${lusakaNow(now).date}T00:00:00+02:00`);
}

function change(now: number, before: number): number | null {
  if (before <= 0) return null;
  return Math.round(((now - before) / before) * 100);
}

/** The shop this person runs; admins who own one get theirs. */
export async function ownShop(ownerId: string) {
  return prisma.shop.findFirst({
    where: { ownerId },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      status: true,
      profileImageUrl: true,
      coverImageUrl: true,
      locationId: true,
      latitude: true,
      longitude: true,
      physicalAddress: true,
      hours: true,
      location: { select: { name: true, slug: true } },
      owner: { select: { firstName: true } },
    },
  });
}

export type OwnShop = NonNullable<Awaited<ReturnType<typeof ownShop>>>;

export interface NeedItem {
  kind: "orders" | "messages" | "soldout" | "looking";
  title: string;
  text: string;
  at: string;
  href: string;
  /** A red dot: something a person is waiting on. */
  urgent: boolean;
}

export interface SetupStep {
  key: "profile" | "location" | "hours" | "products" | "verify" | "promotion";
  label: string;
  done: boolean;
  detail: string | null;
  href: string;
}

const SETUP_NEXT: Record<SetupStep["key"], string> = {
  profile: "add your logo and cover photo so buyers recognise your shop.",
  location: "pin your shop on the map so buyers can find it.",
  hours: "set your opening hours so buyers know when to come.",
  products: "add at least 3 products so buyers have something to order.",
  verify: "verify your shop so buyers see the blue tick.",
  promotion: "make your first promotion. Shops that post often get more views.",
};

const DAY_SHORT: Record<string, string> = { monday: "Mon", tuesday: "Tue", wednesday: "Wed", thursday: "Thu", friday: "Fri", saturday: "Sat", sunday: "Sun" };
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** "Mon to Sat, 08:00 to 18:00": runs of days with the same hours, joined. */
export function weekSummary(week: { day: string; open: number; close: number; closed: boolean }[] | null): string | null {
  if (!week) return null;
  const runs: { from: string; to: string; open: number; close: number }[] = [];
  for (const d of week) {
    if (d.closed) continue;
    const last = runs[runs.length - 1];
    const prevIndex = last ? week.findIndex((w) => w.day === last.to) : -2;
    if (last && last.open === d.open && last.close === d.close && week.indexOf(d) === prevIndex + 1) last.to = d.day;
    else runs.push({ from: d.day, to: d.day, open: d.open, close: d.close });
  }
  if (!runs.length) return null;
  return runs.map((r) => `${DAY_SHORT[r.from] ?? r.from}${r.to !== r.from ? ` to ${DAY_SHORT[r.to] ?? r.to}` : ""}, ${clock(r.open)} to ${clock(r.close)}`).join("; ");
}

export async function setupSteps(shop: OwnShop, productCount: number): Promise<SetupStep[]> {
  const [promotions, sent] = await Promise.all([
    prisma.promotion.count({ where: { shopId: shop.id } }),
    prisma.shop.findUnique({ where: { id: shop.id }, select: { verificationDocuments: true, infoRequestedAt: true } }),
  ]);
  const week = readShopWeek(shop.hours);
  const openDays = week?.filter((d) => !d.closed).length ?? 0;
  const checking = verifyStateOf({ status: shop.status, verificationDocuments: sent?.verificationDocuments ?? null, infoRequestedAt: sent?.infoRequestedAt ?? null }) === "in_review";
  return [
    { key: "profile", label: "Shop name, logo and cover", done: Boolean(shop.name && shop.profileImageUrl && shop.coverImageUrl), detail: null, href: "/shop/settings/profile" },
    {
      key: "location",
      label: "Location and map pin",
      done: Boolean(shop.locationId && shop.latitude !== null && shop.longitude !== null),
      detail: [shop.physicalAddress, shop.location?.name].filter(Boolean).join(", ") || null,
      href: "/shop/settings/location",
    },
    { key: "hours", label: "Opening hours", done: openDays > 0, detail: weekSummary(week), href: "/shop/settings/hours" },
    { key: "products", label: "Add 3 products", done: productCount >= 3, detail: productCount ? `${productCount} product${productCount === 1 ? "" : "s"}` : null, href: "/shop/products" },
    { key: "verify", label: "Verify your shop", done: shop.status === "Verified", detail: checking ? "Being checked" : null, href: "/shop/verify" },
    { key: "promotion", label: "Make your first promotion", done: promotions > 0, detail: null, href: "/shop?post=promotion" },
  ];
}

function namesLine(names: string[], total: number) {
  const shown = names.slice(0, 2);
  if (total <= 2) return shown.join(" and ");
  return `${shown.join(", ")} and ${total - 2} more`;
}

async function needs(shop: OwnShop, ownerId: string, replyMinutes: number): Promise<NeedItem[]> {
  const weekAgo = new Date(Date.now() - 7 * DAY);
  const [unreadChats, newOrders, unread, soldOut, looking] = await Promise.all([
    unreadChatCount(ownerId),
    prisma.order.findMany({
      where: { shopId: shop.id, status: "OrderPlaced" },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { createdAt: true, confirmBy: true, total: true, customer: { select: { firstName: true, lastName: true } }, items: { select: { quantity: true, productName: true } } },
    }),
    prisma.message.findMany({
      where: { isRead: false, senderId: { not: ownerId }, type: { not: "System" }, chat: { isActive: true, participants: { some: { userId: ownerId } } } },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { chatId: true, content: true, senderName: true, createdAt: true, type: true },
    }),
    prisma.product.findMany({
      where: { shopId: shop.id, isService: false, trackStock: true, stock: { lte: 0 } },
      select: { id: true, name: true, updatedAt: true, _count: { select: { productViews: { where: { viewedAt: { gte: weekAgo } } } } } },
      take: 20,
    }),
    shop.locationId
      ? prisma.demandRecord.findMany({
          where: {
            locationId: shop.locationId,
            closedAt: null,
            status: "active",
            expiresAt: { gt: new Date() },
            feedPostId: { not: null },
            customerId: { not: ownerId },
            responses: { none: { shopId: shop.id } },
          },
          orderBy: { createdAt: "desc" },
          take: 10,
          select: { query: true, createdAt: true, feedPostId: true },
        })
      : Promise.resolve([]),
  ]);

  const items: NeedItem[] = [];
  if (newOrders.length) {
    const names = [...new Set(newOrders.map((o) => `${o.customer.firstName} ${o.customer.lastName}`.trim()))];
    // The order that has waited longest sets the deadline (correction 1).
    const deadline = newOrders.map((o) => o.confirmBy?.getTime() ?? o.createdAt.getTime() + replyMinutes * 60_000).sort((a, b) => a - b)[0];
    const left = Math.round((deadline - Date.now()) / 60_000);
    const when = left <= 0 ? "Reply now, they're waiting." : left >= 60 ? `Reply within ${Math.round(left / 60)} hour${Math.round(left / 60) === 1 ? "" : "s"}.` : `Reply within ${left} min.`;
    const only = newOrders.length === 1 ? newOrders[0] : null;
    // One order names the buyer and what they want, so the owner can act without opening it.
    const what = only ? only.items.map((i) => `${i.quantity}× ${i.productName}`).join(", ") : "";
    items.push({
      kind: "orders",
      title: only ? `${names[0] || "A buyer"} ordered` : `${newOrders.length} new orders`,
      text: only ? `${what} · ${formatMoney(Number(only.total))}. ${when}` : `${namesLine(names, names.length)}. ${when}`,
      at: newOrders[0].createdAt.toISOString(),
      href: "/shop/orders",
      urgent: true,
    });
  }
  if (unreadChats && unread.length) {
    const last = unread[0];
    const preview = last.type === "Image" ? "Sent a photo" : last.type === "Voice" ? "Sent a voice note" : last.type === "File" ? "Sent a file" : `“${getMessageReplyPreview(last.content.split("\n")[0], "text").slice(0, 60)}”`;
    items.push({
      kind: "messages",
      title: `${unreadChats} unread chat${unreadChats === 1 ? "" : "s"}`,
      text: `${last.senderName}: ${preview}`,
      at: last.createdAt.toISOString(),
      href: `/shop/chat?chatId=${last.chatId}`,
      urgent: true,
    });
  }
  if (soldOut.length) {
    const top = [...soldOut].sort((a, b) => b._count.productViews - a._count.productViews)[0];
    const looked = top._count.productViews;
    items.push({
      kind: "soldout",
      title: soldOut.length === 1 ? `${top.name} is sold out` : `${soldOut.length} products are sold out`,
      text: looked > 0 ? `${looked} ${looked === 1 ? "person" : "people"} looked at ${soldOut.length === 1 ? "it" : top.name} this week.` : "Add stock so buyers can order again.",
      at: top.updatedAt.toISOString(),
      href: "/shop/products",
      urgent: false,
    });
  }
  if (looking.length) {
    const first = looking[0];
    items.push({
      kind: "looking",
      title: looking.length === 1 ? "A buyer is looking for something" : `${looking.length} buyers are looking for things`,
      text: `“${first.query.slice(0, 70)}${first.query.length > 70 ? "…" : ""}” at ${shop.location?.name ?? "your market"}`,
      at: first.createdAt.toISOString(),
      href: `/post/${first.feedPostId}`,
      urgent: false,
    });
  }
  return items;
}

export interface ShopHomeData {
  shop: { id: string; name: string; logo: string | null; verified: boolean; marketName: string | null; hours: HoursStatus | null; ownerFirstName: string };
  stats: {
    salesToday: number;
    ordersToday: number;
    newOrders: number;
    views: number;
    viewsChange: number | null;
    salesWeek: number;
    salesWeekChange: number | null;
    salesMonth: number;
    salesMonthCount: number;
    /** Orders waiting for the shop to confirm: the same count as Needs you now and the Orders badge. */
    pendingOrders: number;
    products: number;
    /** This week's sales divided by the number of sales; null before the first sale. */
    averageOrder: number | null;
  };
  /** The last 7 days, oldest first, today last (Lusaka dates). */
  week: { date: string; total: number }[];
  /** What sells in the shop's market this week, by category (at least 3 shops per category). */
  trending: TrendRow[];
  today: { online: { count: number; total: number }; walkIn: { count: number; total: number } };
  needs: NeedItem[];
  setup: { done: number; total: number; next: string | null; steps: SetupStep[] };
  featured: { activeUntil: string | null; nextAt: string | null };
}

const lusakaDate = (d: Date) => new Date(d.getTime() + 2 * 3_600_000).toISOString().slice(0, 10);

/** Each of the last 7 days' sales, for the chart on the home. */
async function salesByDay(shopId: string, from: Date, to: Date) {
  const [online, walkIn] = await Promise.all([
    prisma.order.findMany({ where: { shopId, saleRecordedAt: { gte: from, lt: to } }, select: { total: true, saleRecordedAt: true } }),
    prisma.walkInSale.findMany({ where: { shopId, undoneAt: null, createdAt: { gte: from, lt: to } }, select: { total: true, createdAt: true } }),
  ]);
  const days = Array.from({ length: 7 }, (_, i) => ({ date: lusakaDate(new Date(from.getTime() + i * DAY + 3_600_000)), total: 0 }));
  const add = (at: Date | null, total: unknown) => {
    const day = at && days.find((d) => d.date === lusakaDate(at));
    if (day) day.total += Number(total ?? 0);
  };
  online.forEach((o) => add(o.saleRecordedAt, o.total));
  walkIn.forEach((w) => add(w.createdAt, w.total));
  return days;
}

/** What sold (orders handed over, walk-in sales not undone) between two times. */
async function salesBetween(shopId: string, from: Date, to: Date) {
  const [online, walkIn] = await Promise.all([
    prisma.order.aggregate({ where: { shopId, saleRecordedAt: { gte: from, lt: to } }, _sum: { total: true }, _count: { _all: true } }),
    prisma.walkInSale.aggregate({ where: { shopId, undoneAt: null, createdAt: { gte: from, lt: to } }, _sum: { total: true }, _count: { _all: true } }),
  ]);
  return {
    online: { count: online._count._all, total: Number(online._sum.total ?? 0) },
    walkIn: { count: walkIn._count._all, total: Number(walkIn._sum.total ?? 0) },
  };
}

export const FEATURED_HOURS = 48;
export const FEATURED_GAP_DAYS = 7;

/** One featured post at a time, at most once every 7 days (decided 15 Dec). */
export async function featuredState(shopId: string, ownerId: string) {
  const last = await prisma.feedPost.findFirst({
    where: { authorId: ownerId, featuredUntil: { not: null }, OR: [{ relatedShopId: shopId }, { relatedShopId: null }] },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true, featuredUntil: true },
  });
  if (!last) return { activeUntil: null, nextAt: null };
  const now = Date.now();
  const activeUntil = last.featuredUntil && last.featuredUntil.getTime() > now ? last.featuredUntil.toISOString() : null;
  const next = last.createdAt.getTime() + FEATURED_GAP_DAYS * DAY;
  return { activeUntil, nextAt: next > now ? new Date(next).toISOString() : null };
}

export async function shopHomeData(ownerId: string): Promise<ShopHomeData | null> {
  const shop = await ownShop(ownerId);
  if (!shop) return null;
  // Cancel overdue orders first, so the "new orders" count and card never
  // include an order that has already timed out (the Orders page does the same).
  await expireUnconfirmed({ shopId: shop.id }).catch((error) => console.error("No-reply cancel failed:", error));
  const now = new Date();
  const today = lusakaMidnight(now);
  const tomorrow = new Date(today.getTime() + DAY);
  const weekStart = new Date(tomorrow.getTime() - 7 * DAY);
  const prevWeekStart = new Date(weekStart.getTime() - 7 * DAY);
  // First day of the current month in Lusaka time.
  const lusakaNow = new Date(now.getTime() + 2 * 3_600_000);
  const monthStart = new Date(Date.UTC(lusakaNow.getUTCFullYear(), lusakaNow.getUTCMonth(), 1) - 2 * 3_600_000);

  const [config, specialDays, productCount, ordersToday, newOrders, todaySales, week, prevWeek, monthSales, views, featured, days, trending] = await Promise.all([
    prisma.platformConfig.findFirst({ select: { orderReplyMinutes: true } }),
    prisma.shopSpecialDay.findMany({ where: { shopId: shop.id, date: { gte: new Date(today.getTime() - DAY), lte: tomorrow } } }),
    prisma.product.count({ where: { shopId: shop.id } }),
    prisma.order.count({ where: { shopId: shop.id, createdAt: { gte: today, lt: tomorrow } } }),
    prisma.order.count({ where: { shopId: shop.id, status: "OrderPlaced" } }),
    salesBetween(shop.id, today, tomorrow),
    salesBetween(shop.id, weekStart, tomorrow),
    salesBetween(shop.id, prevWeekStart, weekStart),
    salesBetween(shop.id, monthStart, tomorrow),
    prisma.shopActivityEvent.findMany({ where: { shopId: shop.id, eventType: "ShopProfileView", createdAt: { gte: today, lt: tomorrow } }, select: { customerId: true, anonymousSessionId: true } }),
    featuredState(shop.id, ownerId),
    salesByDay(shop.id, weekStart, tomorrow),
    shop.locationId ? marketTrending(shop.locationId, shop.id, weekStart, prevWeekStart) : Promise.resolve([]),
  ]);

  const steps = await setupSteps(shop, productCount);
  const next = steps.find((s) => !s.done);
  const weekTotal = week.online.total + week.walkIn.total;
  const prevTotal = prevWeek.online.total + prevWeek.walkIn.total;
  const uniqueVisitors = new Set((views ?? []).filter((ev) => ev.customerId !== ownerId).map((ev) => ev.customerId || ev.anonymousSessionId).filter(Boolean));
  const uniqueCount = uniqueVisitors.size;
  const special = specialDays.map((d) => ({ date: d.date.toISOString().slice(0, 10), isClosed: d.isClosed, opensAt: d.opensAt, closesAt: d.closesAt }));

  return {
    shop: {
      id: shop.id,
      name: shop.name,
      logo: shop.profileImageUrl,
      verified: shop.status === "Verified",
      marketName: shop.location?.name ?? null,
      hours: shopStatus(readShopWeek(shop.hours), special, now),
      ownerFirstName: shop.owner.firstName,
    },
    stats: {
      salesToday: todaySales.online.total + todaySales.walkIn.total,
      ordersToday,
      newOrders,
      views: uniqueCount,
      viewsChange: change(uniqueCount, 0),
      salesWeek: weekTotal,
      salesWeekChange: change(weekTotal, prevTotal),
      salesMonth: monthSales.online.total + monthSales.walkIn.total,
      salesMonthCount: monthSales.online.count + monthSales.walkIn.count,
      pendingOrders: newOrders,
      products: productCount,
      averageOrder: week.online.count + week.walkIn.count > 0 ? Math.round(weekTotal / (week.online.count + week.walkIn.count)) : null,
    },
    week: days,
    trending,
    today: todaySales,
    needs: await needs(shop, ownerId, config?.orderReplyMinutes ?? 60),
    setup: { done: steps.filter((s) => s.done).length, total: steps.length, next: next ? SETUP_NEXT[next.key] : null, steps },
    featured,
  };
}

/** How a shop's post did: people who saw it, opened its product, ordered it. */
export async function postStats(postId: string, shopId: string) {
  const post = await prisma.feedPost.findUnique({ where: { id: postId }, select: { authorId: true, createdAt: true, relatedProductId: true } });
  if (!post) return null;
  const [seen, opened, orders] = await Promise.all([
    prisma.feedEvent.findMany({ where: { postId, eventType: "View", userId: { not: null, notIn: [post.authorId] } }, distinct: ["userId"], select: { userId: true } }),
    post.relatedProductId
      ? prisma.productView.count({ where: { productId: post.relatedProductId, viewedAt: { gte: post.createdAt } } })
      : Promise.resolve(null),
    post.relatedProductId
      ? prisma.order.count({ where: { shopId, createdAt: { gte: post.createdAt }, status: { not: "Cancelled" }, items: { some: { productId: post.relatedProductId } } } })
      : Promise.resolve(null),
  ]);
  return { seenBy: seen.length, openedProduct: opened, orders };
}

/**
 * Reach for a page of the owner's own posts in one go: people who saw each
 * post, and orders of its product since it went up. Likes come with the post.
 */
export async function postsReach(posts: { id: string; authorId: string; createdAt: Date; productId: string | null; shopId: string | null }[]) {
  if (!posts.length) return new Map<string, { seenBy: number; orders: number | null }>();
  const seen = await prisma.feedEvent.findMany({
    where: { postId: { in: posts.map((p) => p.id) }, eventType: "View", userId: { not: null } },
    distinct: ["postId", "userId"],
    select: { postId: true, userId: true },
  });
  const orders = await Promise.all(
    posts.map((p) =>
      p.productId && p.shopId
        ? prisma.order.count({ where: { shopId: p.shopId, createdAt: { gte: p.createdAt }, status: { not: "Cancelled" }, items: { some: { productId: p.productId } } } })
        : Promise.resolve(null),
    ),
  );
  return new Map(
    posts.map((p, i) => [p.id, { seenBy: seen.filter((e) => e.postId === p.id && e.userId !== p.authorId).length, orders: orders[i] }]),
  );
}
