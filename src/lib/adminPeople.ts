import type { Prisma, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { MARKET_WHERE } from "@/lib/markets";
import { shortOrderId } from "@/lib/format";
import { maskPhone } from "@/lib/adminShopsView";

/** The admin Users page: people with masked phone numbers, and one person's panel. */

export type PeopleFilter = "everyone" | "buyers" | "owners" | "admins" | "suspended";

function peopleWhere(filter: PeopleFilter): Prisma.UserWhereInput {
  const role: Partial<Record<PeopleFilter, UserRole>> = { buyers: "Customer", owners: "ShopOwner", admins: "Admin" };
  if (filter === "suspended") return { status: "Suspended" };
  return role[filter] ? { role: role[filter] } : {};
}

const ROLE: Record<string, "buyer" | "shop_owner" | "admin"> = { Customer: "buyer", ShopOwner: "shop_owner", Admin: "admin" };

export async function peopleList(filter: PeopleFilter, q: string, page: number) {
  const term = q.trim();
  const digits = term.replace(/\D/g, "");
  const search: Prisma.UserWhereInput = term
    ? {
        OR: [
          { firstName: { contains: term, mode: "insensitive" } },
          { lastName: { contains: term, mode: "insensitive" } },
          { email: { contains: term, mode: "insensitive" } },
          ...(digits.length >= 4 ? [{ phone: { contains: digits.slice(-9) } }] : []),
        ],
      }
    : {};
  const where: Prisma.UserWhereInput = { AND: [peopleWhere(filter), search] };
  const limit = 40;
  const filters: PeopleFilter[] = ["everyone", "buyers", "owners", "admins", "suspended"];
  const [rows, total, counts, owners] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      select: { id: true, firstName: true, lastName: true, avatarUrl: true, phone: true, role: true, status: true, location: true, createdAt: true, adminRole: true },
    }),
    prisma.user.count({ where }),
    Promise.all(filters.map((f) => prisma.user.count({ where: peopleWhere(f) }))),
    prisma.user.count({ where: { role: "ShopOwner", shops: { some: {} } } }),
  ]);
  const markets = await marketNames(rows.map((r) => r.location));
  return {
    people: rows.map((u) => ({
      id: u.id,
      name: `${u.firstName} ${u.lastName}`.trim(),
      avatar: u.avatarUrl,
      phone: maskPhone(u.phone),
      role: ROLE[u.role],
      suspended: u.status === "Suspended",
      market: u.location ? markets.get(u.location) ?? null : null,
      joined: u.createdAt.toISOString(),
    })),
    total,
    page,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    counts: Object.fromEntries(filters.map((f, i) => [f, counts[i]])) as Record<PeopleFilter, number>,
    runShops: owners,
  };
}

async function marketNames(values: (string | null)[]) {
  const keys = [...new Set(values.filter((v): v is string => Boolean(v)))];
  if (!keys.length) return new Map<string, string>();
  const rows = await prisma.location.findMany({ where: { ...MARKET_WHERE, OR: [{ slug: { in: keys } }, { name: { in: keys } }] }, select: { slug: true, name: true } });
  const map = new Map<string, string>();
  for (const r of rows) {
    map.set(r.slug, r.name);
    map.set(r.name, r.name);
  }
  return map;
}

export async function personPanel(userId: string) {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      avatarUrl: true,
      phone: true,
      role: true,
      adminRole: true,
      status: true,
      suspendedReason: true,
      location: true,
      createdAt: true,
      lastActiveAt: true,
      emailVerifiedAt: true,
      shops: { take: 1, select: { id: true, name: true, status: true } },
    },
  });
  if (!u) return null;
  const [collected, cancelled, reportsMade, reportsAgainst, lastOrders, markets, history, reviews, posts, comments, messages] = await Promise.all([
    prisma.order.count({ where: { customerId: userId, status: { in: ["Completed", "Delivered"] } } }),
    prisma.order.count({ where: { customerId: userId, status: "Cancelled" } }),
    prisma.report.count({ where: { reporterId: userId } }),
    prisma.report.count({ where: { OR: [{ targetType: "User", targetId: userId, NOT: { reporterId: userId } }, ...(u.shops[0] ? [{ shopId: u.shops[0].id }] : [])] } }),
    prisma.order.findMany({ where: { customerId: userId }, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, status: true, shop: { select: { name: true } } } }),
    marketNames([u.location]),
    prisma.adminLog.findMany({ where: { targetId: userId }, orderBy: { createdAt: "desc" }, take: 10, select: { action: true, adminName: true, createdAt: true } }),
    prisma.review.count({ where: { customerId: userId } }),
    prisma.feedPost.count({ where: { authorId: userId } }),
    prisma.feedComment.count({ where: { authorId: userId } }),
    prisma.message.count({ where: { senderId: userId } }),
  ]);
  const statusWord: Record<string, string> = { OrderPlaced: "New", Approved: "Confirmed", ReadyForPickup: "Ready", Completed: "Collected", Delivered: "Collected", Cancelled: "Cancelled" };
  return {
    id: u.id,
    name: `${u.firstName} ${u.lastName}`.trim(),
    email: u.email,
    avatar: u.avatarUrl,
    phone: maskPhone(u.phone),
    role: ROLE[u.role],
    adminRole: u.adminRole,
    suspended: u.status === "Suspended" ? { reason: u.suspendedReason } : null,
    emailConfirmed: Boolean(u.emailVerifiedAt),
    market: u.location ? markets.get(u.location) ?? u.location : null,
    joined: u.createdAt.toISOString(),
    lastActive: u.lastActiveAt.toISOString(),
    shop: u.shops[0] ?? null,
    numbers: { collected, cancelled, reportsMade, reportsAgainst },
    lastOrders: lastOrders.map((o) => ({ id: o.id, ref: shortOrderId(o.id), shop: o.shop.name, status: statusWord[o.status] ?? "In progress" })),
    // The users API refuses to delete anyone with history; the panel only offers it when it can work.
    canDelete: lastOrders.length === 0 && reviews === 0 && comments === 0 && messages === 0,
    posts,
    history: history.map((h) => ({ action: h.action, by: h.adminName, at: h.createdAt.toISOString() })),
  };
}

export async function personPhone(userId: string) {
  return prisma.user.findUnique({ where: { id: userId }, select: { firstName: true, lastName: true, phone: true } });
}
