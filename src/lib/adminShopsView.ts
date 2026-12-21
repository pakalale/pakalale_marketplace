import type { Prisma, ShopStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hasSentDocuments, REQUIRED } from "@/lib/shopVerification";
import { splitAddress } from "@/lib/openShop";

/**
 * The admin's views of shops: the verification queue, one shop to review,
 * the shops list and a shop's admin page. Phone numbers leave this file
 * masked; the full number comes only from the reveal route, which logs it.
 */

const DAY = 86_400_000;

/** "+260 97 *** 4567": enough to recognise, not enough to call. */
export function maskPhone(raw: string | null | undefined): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (!digits) return null;
  const local = digits.startsWith("260") ? digits.slice(3) : digits.startsWith("0") ? digits.slice(1) : digits;
  if (local.length < 7) return "***";
  return `+260 ${local.slice(0, 2)} *** ${local.slice(-4)}`;
}

/* ---------------------------------------------------------- verification */

export type VerifyFilter = "waiting" | "info" | "approved" | "rejected";

function verifyWhere(filter: VerifyFilter): Prisma.ShopWhereInput {
  if (filter === "approved") return { status: "Verified" };
  if (filter === "rejected") return { status: "Rejected" };
  if (filter === "info") return { status: "Pending", infoRequestedAt: { not: null } };
  return { status: "Pending", infoRequestedAt: null };
}

/** The photos the shop sent (never its unsent draft), by name. */
function sentDocs(value: unknown): Record<string, string | undefined> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) if (k !== "draft" && typeof v === "string" && v) out[k] = v;
  return out;
}

function photoCount(docs: unknown) {
  const urls = sentDocs(docs);
  return REQUIRED.filter((k) => Boolean(urls[k])).length;
}

export async function verificationQueue(filter: VerifyFilter, q: string) {
  const term = q.trim();
  const search: Prisma.ShopWhereInput = term
    ? { OR: [{ name: { contains: term, mode: "insensitive" } }, { owner: { OR: [{ firstName: { contains: term, mode: "insensitive" } }, { lastName: { contains: term, mode: "insensitive" } }] } }] }
    : {};
  const rows = await prisma.shop.findMany({
    where: { AND: [verifyWhere(filter), search] },
    select: {
      id: true,
      name: true,
      status: true,
      profileImageUrl: true,
      verificationDocuments: true,
      infoRequestedAt: true,
      verifiedAt: true,
      updatedAt: true,
      owner: { select: { firstName: true, lastName: true } },
      location: { select: { name: true } },
      verificationHistory: { orderBy: { createdAt: "desc" }, take: 1, select: { action: true, createdAt: true } },
    },
    take: 200,
  });
  const counts = await Promise.all((["waiting", "info", "approved", "rejected"] as VerifyFilter[]).map((f) => prisma.shop.findMany({ where: verifyWhere(f), select: { verificationDocuments: true } })));
  // Waiting means photos actually sent; a pending shop that never sent any isn't in the queue.
  const sentOnly = (list: { verificationDocuments: unknown }[], f: VerifyFilter) => (f === "waiting" ? list.filter((s) => hasSentDocuments(s.verificationDocuments)).length : list.length);
  const shops = rows
    .filter((s) => filter !== "waiting" || hasSentDocuments(s.verificationDocuments))
    .map((s) => ({
      id: s.id,
      name: s.name,
      logo: s.profileImageUrl,
      owner: `${s.owner.firstName} ${s.owner.lastName}`.trim(),
      market: s.location?.name ?? null,
      sentAt: (s.verificationHistory[0]?.createdAt ?? s.updatedAt).toISOString(),
      photos: photoCount(s.verificationDocuments),
      legacy: !sentDocs(s.verificationDocuments).nrcFront && Boolean(sentDocs(s.verificationDocuments).nationalId),
      status: s.status,
      infoRequested: Boolean(s.infoRequestedAt),
    }))
    // The queue is oldest first, so nobody waits longest.
    .sort((a, b) => (filter === "waiting" || filter === "info" ? a.sentAt.localeCompare(b.sentAt) : b.sentAt.localeCompare(a.sentAt)));
  return {
    shops,
    counts: { waiting: sentOnly(counts[0], "waiting"), info: counts[1].length, approved: counts[2].length, rejected: counts[3].length },
  };
}

/** One shop for the review screen: its photos (as proxy links), the facts and its place in the queue. */
export async function verificationReview(shopId: string) {
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    select: {
      id: true,
      name: true,
      status: true,
      createdAt: true,
      physicalAddress: true,
      contactPhone: true,
      verificationDocuments: true,
      infoRequestMessage: true,
      rejectedReason: true,
      latitude: true,
      longitude: true,
      owner: { select: { id: true, firstName: true, lastName: true, phone: true } },
      location: { select: { name: true } },
      _count: { select: { products: true, orders: true, reports: true } },
      verificationHistory: { orderBy: { createdAt: "desc" }, take: 8, select: { action: true, note: true, adminName: true, createdAt: true } },
    },
  });
  if (!shop) return null;
  const urls = sentDocs(shop.verificationDocuments);
  const queue = await verificationQueue("waiting", "");
  const index = queue.shops.findIndex((s) => s.id === shop.id);
  const proxy = (url?: string) => (url ? `/api/shops/documents?${new URLSearchParams({ shopId: shop.id, url })}` : null);
  const { stall } = splitAddress(shop.physicalAddress);
  return {
    id: shop.id,
    name: shop.name,
    status: shop.status,
    openedAt: shop.createdAt.toISOString(),
    owner: { id: shop.owner.id, name: `${shop.owner.firstName} ${shop.owner.lastName}`.trim(), phone: maskPhone(shop.owner.phone || shop.contactPhone) },
    market: [shop.location?.name, stall].filter(Boolean).join(", ") || null,
    hasPin: shop.latitude != null && shop.longitude != null,
    products: shop._count.products,
    orders: shop._count.orders,
    reports: shop._count.reports,
    photos: [
      { key: "nrcFront", label: "NRC, front", url: proxy(urls.nrcFront) },
      { key: "nrcBack", label: "NRC, back", url: proxy(urls.nrcBack) },
      { key: "shopFront", label: "Shop front with sign", url: proxy(urls.shopFront) },
      { key: "ownerInShop", label: "Owner inside the shop", url: proxy(urls.ownerInShop) },
      ...(urls.papers ? [{ key: "papers", label: "PACRA or council papers", url: proxy(urls.papers) }] : []),
      // Shops verified before the photo set (5f) sent these instead.
      ...(["nationalId", "businessLicense", "taxCertificate"] as const).filter((k) => urls[k]).map((k) => ({ key: k, label: { nationalId: "National ID", businessLicense: "Business licence", taxCertificate: "Tax certificate" }[k], url: proxy(urls[k]) })),
    ],
    message: shop.infoRequestMessage ?? shop.rejectedReason ?? null,
    history: shop.verificationHistory.map((h) => ({ action: h.action, note: h.note, by: h.adminName, at: h.createdAt.toISOString() })),
    queue: { position: index >= 0 ? index + 1 : null, total: queue.shops.length, next: queue.shops.find((s, i) => i > index && s.id !== shop.id)?.id ?? (index === -1 ? queue.shops[0]?.id ?? null : null) },
  };
}

/* ---------------------------------------------------------------- shops */

export type ShopFilter = "all" | "verified" | "pending" | "not_verified" | "suspended";

function shopWhere(filter: ShopFilter): Prisma.ShopWhereInput {
  const status: Record<Exclude<ShopFilter, "all">, ShopStatus> = { verified: "Verified", pending: "Pending", not_verified: "Rejected", suspended: "Suspended" };
  return filter === "all" ? {} : { status: status[filter] };
}

export async function shopsList(filter: ShopFilter, q: string) {
  const term = q.trim();
  const digits = term.replace(/\D/g, "");
  const search: Prisma.ShopWhereInput = term
    ? {
        OR: [
          { name: { contains: term, mode: "insensitive" } },
          { owner: { OR: [{ firstName: { contains: term, mode: "insensitive" } }, { lastName: { contains: term, mode: "insensitive" } }, { email: { contains: term, mode: "insensitive" } }] } },
          // Searching by number finds the shop without showing the number.
          ...(digits.length >= 4 ? [{ contactPhone: { contains: digits.slice(-9) } }, { owner: { phone: { contains: digits.slice(-9) } } }] : []),
        ],
      }
    : {};
  const since = new Date(Date.now() - 30 * DAY);
  const filters: ShopFilter[] = ["all", "verified", "pending", "not_verified", "suspended"];
  const [rows, counts, marketCount] = await Promise.all([
    prisma.shop.findMany({
      where: { AND: [shopWhere(filter), search] },
      orderBy: { createdAt: "desc" },
      take: 300,
      select: {
        id: true,
        name: true,
        status: true,
        profileImageUrl: true,
        rating: true,
        totalReviews: true,
        owner: { select: { firstName: true, lastName: true } },
        location: { select: { name: true } },
        _count: { select: { products: true, orders: { where: { createdAt: { gte: since } } } } },
      },
    }),
    Promise.all(filters.map((f) => prisma.shop.count({ where: shopWhere(f) }))),
    prisma.shop.findMany({ where: { locationId: { not: null } }, distinct: ["locationId"], select: { locationId: true } }),
  ]);
  return {
    shops: rows.map((s) => ({
      id: s.id,
      name: s.name,
      logo: s.profileImageUrl,
      owner: `${s.owner.firstName} ${s.owner.lastName}`.trim(),
      market: s.location?.name ?? null,
      status: s.status,
      products: s._count.products,
      orders30: s._count.orders,
      rating: s.totalReviews ? Number(s.rating ?? 0) : null,
    })),
    counts: Object.fromEntries(filters.map((f, i) => [f, counts[i]])) as Record<ShopFilter, number>,
    markets: marketCount.length,
  };
}

/** A shop's admin page: facts, numbers, reports, and the history the team keeps. */
export async function shopAdmin(shopId: string) {
  const since = new Date(Date.now() - 30 * DAY);
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    select: {
      id: true,
      name: true,
      status: true,
      createdAt: true,
      profileImageUrl: true,
      physicalAddress: true,
      contactPhone: true,
      rating: true,
      totalReviews: true,
      suspendedAt: true,
      suspendedReason: true,
      rejectedReason: true,
      owner: { select: { id: true, firstName: true, lastName: true, phone: true, email: true } },
      location: { select: { name: true } },
      _count: { select: { products: true, orders: { where: { createdAt: { gte: since } } } } },
      reports: { orderBy: { createdAt: "desc" }, take: 20, select: { id: true, reason: true, details: true, status: true, kind: true, createdAt: true, reporter: { select: { firstName: true, lastName: true } } } },
      verificationHistory: { orderBy: { createdAt: "desc" }, take: 20, select: { action: true, note: true, adminName: true, createdAt: true } },
    },
  });
  if (!shop) return null;
  const logs = await prisma.adminLog.findMany({ where: { targetId: shop.id }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, action: true, adminName: true, details: true, createdAt: true } });
  const { stall } = splitAddress(shop.physicalAddress);
  const history = [
    ...shop.verificationHistory.map((h, i) => ({ id: `v${i}`, title: verificationTitle(h.action, h.adminName), note: h.note, at: h.createdAt })),
    ...logs
      // Verification decisions already show from the shop's own history.
      .filter((l) => !["shop.verify", "shop.reject", "shop.request_info"].includes(l.action))
      .map((l) => ({ id: l.id, title: logTitle(l.action, l.adminName), note: noteOf(l.details), at: l.createdAt })),
    { id: "opened", title: "Shop opened", note: null, at: shop.createdAt },
  ].sort((a, b) => b.at.getTime() - a.at.getTime());
  return {
    id: shop.id,
    name: shop.name,
    logo: shop.profileImageUrl,
    status: shop.status,
    openedAt: shop.createdAt.toISOString(),
    owner: { id: shop.owner.id, name: `${shop.owner.firstName} ${shop.owner.lastName}`.trim() },
    phone: maskPhone(shop.contactPhone || shop.owner.phone),
    market: [shop.location?.name, stall].filter(Boolean).join(", ") || null,
    suspended: shop.status === "Suspended" ? { since: shop.suspendedAt?.toISOString() ?? null, reason: shop.suspendedReason } : null,
    stats: {
      products: shop._count.products,
      orders30: shop._count.orders,
      reports: shop.reports.length,
      rating: shop.totalReviews ? Number(shop.rating ?? 0) : null,
      reviews: shop.totalReviews,
    },
    reports: shop.reports.map((r) => ({ id: r.id, text: r.details || r.reason.replace(/_/g, " "), from: `${r.reporter.firstName} ${r.reporter.lastName}`.trim(), at: r.createdAt.toISOString(), open: r.status === "Open", dispute: r.kind === "Dispute" })),
    history: history.map((h) => ({ ...h, at: h.at.toISOString() })),
  };
}

function verificationTitle(action: string, by: string | null) {
  const what: Record<string, string> = { Submitted: "Photos sent for checking", Verified: "Verified", Rejected: "Turned down", InfoRequested: "Asked for a new photo", Suspended: "Suspended", Reinstated: "Suspension lifted" };
  return `${what[action] ?? action}${by ? ` by ${by}` : ""}`;
}

function logTitle(action: string, by: string) {
  const what: Record<string, string> = { "shop.suspend": "Suspended", "shop.reinstate": "Suspension lifted", "shop.note": "Note", "shop.warn": "Warning sent", "phone.reveal": "Phone number shown", "papers.open": "Papers opened", "shop.documents.update": "Documents changed" };
  return `${what[action] ?? action} by ${by}`;
}

function noteOf(details: unknown): string | null {
  if (!details || typeof details !== "object") return null;
  const d = details as Record<string, unknown>;
  const v = d.note ?? d.reason;
  return typeof v === "string" && v ? v : null;
}

/** The full number, for the reveal route (which logs it). */
export async function shopPhone(shopId: string) {
  const shop = await prisma.shop.findUnique({ where: { id: shopId }, select: { id: true, name: true, contactPhone: true, owner: { select: { phone: true } } } });
  if (!shop) return null;
  return { name: shop.name, phone: shop.contactPhone || shop.owner.phone || null };
}
