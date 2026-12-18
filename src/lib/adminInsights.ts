import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { invalidateCache } from "@/lib/cache";
import { lusakaMidnight } from "@/lib/shopHome";
import { lusakaNow } from "@/lib/openingHours";
import { MARKET_WHERE } from "@/lib/markets";
import { NO_REPLY_REASON } from "@/lib/orderFlow";
import { LEGAL_PAGES, type LegalSlug } from "@/lib/legalPages";
import { normalizeZambianMobile } from "@/lib/openShop";
import { ADMIN_ROLE_LABELS, hasAdminPermission, type AdminPermission, type AdminSubRole } from "@/lib/adminPermissions";

/** Admin: platform analytics, the audit log, the team, content pages and settings. */

export class InsightError extends Error {
  constructor(message: string, public status = 400, public field?: string) {
    super(message);
  }
}

const DAY = 86_400_000;
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : null);
const change = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

/* -------------------------------------------------------------- analytics */

export async function platformAnalytics(days: 7 | 14 | 90) {
  const today = lusakaMidnight();
  const from = new Date(today.getTime() - (days - 1) * DAY);
  const before = new Date(from.getTime() - days * DAY);
  const [orders, previous, viewers, markets] = await Promise.all([
    prisma.order.findMany({
      where: { createdAt: { gte: from } },
      select: { createdAt: true, total: true, status: true, customerId: true, cancellationReason: true, cancelledBy: true, shop: { select: { locationId: true } } },
    }),
    prisma.order.findMany({ where: { createdAt: { gte: before, lt: from } }, select: { total: true, status: true } }),
    prisma.productView.findMany({ where: { viewedAt: { gte: from }, userId: { not: null } }, distinct: ["userId"], select: { userId: true } }),
    prisma.location.findMany({ where: MARKET_WHERE, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const live = (o: { status: string }) => o.status !== "Cancelled";
  const collected = (o: { status: string }) => o.status === "Completed" || o.status === "Delivered";
  const noReply = (o: { cancelledBy: string | null; cancellationReason: string | null }) => o.cancelledBy === "System" && o.cancellationReason === NO_REPLY_REASON;
  const value = (list: { total: unknown; status: string }[]) => list.filter(live).reduce((s, o) => s + Number(o.total), 0);

  // Orders per day (per week for 90 days), today last.
  const buckets = days === 90 ? 13 : days;
  const size = days === 90 ? 7 : 1;
  const perDay = Array.from({ length: buckets }, (_, i) => {
    const start = new Date(today.getTime() - (buckets - 1 - i) * size * DAY);
    return { date: lusakaNow(new Date(start.getTime() + 12 * 3_600_000)).date, start: start.getTime(), count: 0 };
  });
  for (const o of orders) {
    if (!live(o)) continue;
    const t = o.createdAt.getTime();
    for (let i = perDay.length - 1; i >= 0; i--) {
      if (t >= perDay[i].start) {
        perDay[i].count += 1;
        break;
      }
    }
  }

  const finished = orders.filter((o) => o.status === "Cancelled" || collected(o));
  const buyers = new Set(orders.map((o) => o.customerId));
  const collectors = new Set(orders.filter(collected).map((o) => o.customerId));
  const byMarket = markets.map((m) => {
    const here = orders.filter((o) => o.shop.locationId === m.id);
    const done = here.filter((o) => o.status === "Cancelled" || collected(o));
    return { id: m.id, name: m.name, orders: here.filter(live).length, value: value(here), collected: pct(here.filter(collected).length, done.length), noReply: pct(here.filter(noReply).length, here.length) };
  });
  const allDone = finished.length;
  return {
    days,
    from: lusakaNow(from).date,
    stats: {
      orders: orders.filter(live).length,
      ordersChange: change(orders.filter(live).length, previous.filter(live).length),
      value: value(orders),
      valueChange: change(value(orders), value(previous)),
      // Of the orders that have finished one way or the other.
      collected: pct(orders.filter(collected).length, allDone),
      noReply: pct(orders.filter(noReply).length, orders.length),
    },
    perDay: perDay.map(({ date, count }) => ({ date, count })),
    bucket: size === 7 ? "week" : "day",
    // Each step counts people from the step before, so it can only narrow:
    // views were only recorded from Phase 5d on, and some buyers order from a link.
    funnel: (() => {
      const saw = new Set(viewers.map((v) => v.userId!));
      const ordered = [...buyers].filter((id) => saw.has(id));
      return { saw: saw.size, ordered: ordered.length, collected: ordered.filter((id) => collectors.has(id)).length };
    })(),
    markets: byMarket.filter((m) => m.orders > 0 || m.value > 0),
    totals: { orders: orders.filter(live).length, value: value(orders), collected: pct(orders.filter(collected).length, allDone), noReply: pct(orders.filter(noReply).length, orders.length) },
  };
}

/* --------------------------------------------------------------- audit log */

export type AuditFilter = "everything" | "private" | "decisions" | "settings";
const AUDIT_ACTIONS: Record<Exclude<AuditFilter, "everything">, Prisma.AdminLogWhereInput> = {
  private: { action: { in: ["papers.open", "phone.reveal"] } },
  decisions: { OR: [{ action: { startsWith: "shop." } }, { action: { startsWith: "report." } }, { action: { startsWith: "order." } }, { action: { startsWith: "user." } }] },
  settings: { OR: [{ action: { startsWith: "settings." } }, { action: { startsWith: "location." } }, { action: { startsWith: "category." } }, { action: { startsWith: "banner." } }, { action: { startsWith: "broadcast." } }, { action: { startsWith: "content." } }, { action: { startsWith: "admin." } }] },
};

export const ACTION_WORDS: Record<string, string> = {
  "papers.open": "Opened verification papers",
  "phone.reveal": "Showed a full phone number",
  "shop.verify": "Approved a shop",
  "shop.reject": "Turned down a shop",
  "shop.request_info": "Asked a shop for a new photo",
  "shop.suspend": "Suspended a shop",
  "shop.reinstate": "Lifted a shop's suspension",
  "shop.note": "Added a note on a shop",
  "shop.warn": "Warned a shop",
  "order.cancel": "Cancelled an order",
  "report.reply": "Replied to a report",
  "report.close": "Closed a report",
  "user.suspend": "Suspended an account",
  "user.reactivate": "Lifted an account's suspension",
  "user.set_role": "Changed an account type",
  "user.set_admin_role": "Changed an admin role",
  "user.delete": "Deleted an account",
  "admin.add": "Added an admin",
  "admin.remove": "Removed an admin",
  "location.create": "Added a market",
  "location.update": "Changed a market",
  "category.add": "Added a category",
  "category.save": "Changed a category",
  "banner.publish": "Published a banner",
  "banner.stop": "Stopped a banner",
  "banner.draft": "Saved a banner draft",
  "banner.save": "Changed a banner",
  "broadcast.send": "Sent a broadcast",
  "content.publish": "Published a page",
  "content.draft": "Saved a page draft",
  "settings.update": "Changed a setting",
};

export async function auditLog(filter: AuditFilter, q: string, page: number, limit = 50) {
  const term = q.trim();
  const where: Prisma.AdminLogWhereInput = {
    AND: [
      filter === "everything" ? {} : AUDIT_ACTIONS[filter],
      term ? { OR: [{ adminName: { contains: term, mode: "insensitive" } }, { targetLabel: { contains: term, mode: "insensitive" } }, { action: { contains: term, mode: "insensitive" } }] } : {},
    ],
  };
  const [rows, total] = await Promise.all([
    prisma.adminLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * limit, take: limit, select: { id: true, createdAt: true, adminName: true, action: true, targetType: true, targetLabel: true, details: true } }),
    prisma.adminLog.count({ where }),
  ]);
  return {
    entries: rows.map((r) => ({
      id: r.id,
      at: r.createdAt.toISOString(),
      who: r.adminName,
      what: ACTION_WORDS[r.action] ?? r.action.replace(/[._]/g, " "),
      to: r.targetLabel ?? r.targetType.toLowerCase(),
    })),
    total,
    page,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

/* -------------------------------------------------------------------- team */

const ADMIN_DB_TO_API: Record<string, AdminSubRole> = { SuperAdmin: "super_admin", FinanceAdmin: "finance_admin", VerificationOfficer: "verification_officer", SupportAdmin: "support_admin" };

/** What each role can do, in words, from the real permission table. */
const CAPABILITIES: { label: string; permission: AdminPermission }[] = [
  { label: "Verify shops", permission: "shops:write" },
  { label: "Answer and close reports", permission: "reports:write" },
  { label: "Suspend people", permission: "users:write" },
  { label: "See orders and full phone numbers", permission: "transactions:read" },
  { label: "Cancel orders", permission: "transactions:write" },
  { label: "Edit markets", permission: "locations:write" },
  { label: "Edit categories, banners and pages", permission: "catalogue:write" },
  { label: "Send broadcasts", permission: "broadcasts:send" },
  { label: "See and change revenue", permission: "revenue:write" },
  { label: "Change the team and settings", permission: "users:roles" },
];

export async function teamAdmin() {
  const admins = await prisma.user.findMany({
    where: { role: "Admin" },
    orderBy: { createdAt: "asc" },
    select: { id: true, firstName: true, lastName: true, email: true, avatarUrl: true, adminRole: true, lastActiveAt: true, status: true, totpEnabledAt: true },
  });
  const roles = Object.keys(ADMIN_ROLE_LABELS) as AdminSubRole[];
  return {
    people: admins.map((a) => ({
      id: a.id,
      name: `${a.firstName} ${a.lastName}`.trim() || a.email,
      email: a.email,
      avatar: a.avatarUrl,
      role: a.adminRole ? ADMIN_DB_TO_API[a.adminRole] ?? "support_admin" : "super_admin",
      lastActive: a.lastActiveAt.toISOString(),
      suspended: a.status === "Suspended",
      twoStep: Boolean(a.totpEnabledAt),
    })),
    roles: roles.map((r) => ({ id: r, label: ADMIN_ROLE_LABELS[r] })),
    capabilities: CAPABILITIES.map((c) => ({ label: c.label, roles: Object.fromEntries(roles.map((r) => [r, hasAdminPermission(r, c.permission)])) as Record<AdminSubRole, boolean> })),
  };
}

/* ----------------------------------------------------------- content pages */

/** The draft text for a policy that was never published: the app's own version, gaps marked. */
function defaultMarkdown(slug: LegalSlug) {
  const page = LEGAL_PAGES.find((p) => p.slug === slug)!;
  return page.sections
    .map((s, i) => [`## ${i + 1}. ${s.title}`, ...(s.text ?? []), ...(s.missing ? [`[Text coming from Pakalale: ${s.missing}]`] : [])].join("\n\n"))
    .join("\n\n");
}

export async function contentPages() {
  const rows = await prisma.contentPage.findMany({
    where: { slug: { startsWith: "legal/" } },
    select: { slug: true, title: true, liveVersion: true, updatedAt: true, versions: { orderBy: { version: "desc" }, take: 1, select: { version: true, publishedAt: true, createdAt: true } } },
  });
  return {
    pages: LEGAL_PAGES.map((p) => {
      const row = rows.find((r) => r.slug === `legal/${p.slug}`);
      const latest = row?.versions[0];
      return {
        slug: p.slug,
        title: row?.title ?? p.title,
        kind: "Policy",
        live: row?.liveVersion ?? null,
        latest: latest?.version ?? null,
        draftNewer: Boolean(latest && !latest.publishedAt),
        updatedAt: (latest?.createdAt ?? row?.updatedAt)?.toISOString() ?? null,
      };
    }),
  };
}

export async function contentPage(slug: LegalSlug) {
  const base = LEGAL_PAGES.find((p) => p.slug === slug);
  if (!base) throw new InsightError("Page not found", 404);
  const row = await prisma.contentPage.findUnique({
    where: { slug: `legal/${slug}` },
    select: {
      title: true,
      liveVersion: true,
      versions: { orderBy: { version: "desc" }, take: 20, select: { version: true, summary: true, body: true, changeNote: true, publishedAt: true, createdAt: true, editedBy: { select: { firstName: true, lastName: true } } } },
    },
  });
  const latest = row?.versions[0];
  return {
    slug,
    title: row?.title ?? base.title,
    live: row?.liveVersion ?? null,
    // What the editor opens with: the newest version, or the app's draft text.
    summary: latest?.summary ?? base.summary,
    body: latest?.body ?? defaultMarkdown(slug),
    fromApp: !latest,
    history: (row?.versions ?? []).map((v) => ({
      version: v.version,
      note: v.changeNote,
      published: v.publishedAt?.toISOString() ?? null,
      at: v.createdAt.toISOString(),
      by: v.editedBy ? `${v.editedBy.firstName} ${v.editedBy.lastName}`.trim() : null,
    })),
  };
}

export async function saveContent(slug: LegalSlug, input: Record<string, unknown>, adminId: string) {
  const base = LEGAL_PAGES.find((p) => p.slug === slug);
  if (!base) throw new InsightError("Page not found", 404);
  const title = typeof input.title === "string" && input.title.trim() ? input.title.trim().slice(0, 120) : base.title;
  const body = typeof input.body === "string" ? input.body.replace(/\r\n/g, "\n").trim() : "";
  if (body.length < 20) throw new InsightError("Write the page first", 400, "body");
  if (body.length > 40_000) throw new InsightError("That's too long for one page", 400, "body");
  const summary = (Array.isArray(input.summary) ? input.summary : []).map((s) => (typeof s === "string" ? s.trim().slice(0, 200) : "")).filter(Boolean).slice(0, 6);
  const changeNote = typeof input.changeNote === "string" ? input.changeNote.trim().slice(0, 300) : "";
  const publish = input.publish === true;
  if (publish && !changeNote) throw new InsightError("Say what changed, for the history", 400, "changeNote");
  if (publish && /\[Text coming from Pakalale/i.test(body)) throw new InsightError("Replace every [Text coming from Pakalale …] line before publishing", 400, "body");
  const page = await prisma.contentPage.upsert({ where: { slug: `legal/${slug}` }, create: { slug: `legal/${slug}`, title, kind: "Policy" }, update: { title }, select: { id: true } });
  const last = await prisma.contentPageVersion.findFirst({ where: { pageId: page.id }, orderBy: { version: "desc" }, select: { version: true, publishedAt: true } });
  const now = new Date();
  // An unpublished draft is replaced in place; a published one is never changed.
  let version: number;
  if (last && !last.publishedAt) {
    version = last.version;
    await prisma.contentPageVersion.update({ where: { pageId_version: { pageId: page.id, version } }, data: { summary, body, changeNote: changeNote || null, editedById: adminId, ...(publish ? { publishedAt: now } : {}) } });
  } else {
    version = (last?.version ?? 0) + 1;
    await prisma.contentPageVersion.create({ data: { pageId: page.id, version, summary, body, changeNote: changeNote || null, editedById: adminId, ...(publish ? { publishedAt: now } : {}) } });
  }
  if (publish) await prisma.contentPage.update({ where: { id: page.id }, data: { liveVersion: version } });
  return { page: await contentPage(slug), version, published: publish, title };
}

/* ---------------------------------------------------------------- settings */

export async function platformSettings() {
  const row = await prisma.platformConfig.findUnique({ where: { key: "default" }, select: { supportPhone: true, orderReplyMinutes: true, shopActivationTarget: true, noticePeriodDays: true } });
  return {
    supportPhone: row?.supportPhone ?? null,
    // Correction 1: fixed at an hour for everyone, so it isn't changed here.
    replyMinutes: 60,
    freeLaunch: { target: row?.shopActivationTarget ?? 100, noticeDays: row?.noticePeriodDays ?? 30, shops: await prisma.shop.count({ where: { status: { notIn: ["Rejected", "Suspended"] } } }) },
    maintenance: process.env.MAINTENANCE_MODE === "1",
  };
}

export async function saveSupportPhone(raw: unknown, adminId: string) {
  const value = typeof raw === "string" ? raw.trim() : "";
  const phone = value ? normalizeZambianMobile(value) : null;
  if (value && !phone) throw new InsightError("Check the number: 9 digits after +260", 400, "supportPhone");
  await prisma.platformConfig.upsert({ where: { key: "default" }, create: { key: "default", supportPhone: phone, updatedById: adminId }, update: { supportPhone: phone, updatedById: adminId } });
  invalidateCache("support:");
  return platformSettings();
}

/** For Help and Contact: the number people can call, once it's set. */
export async function supportContact() {
  const row = await prisma.platformConfig.findUnique({ where: { key: "default" }, select: { supportPhone: true } });
  return { phone: row?.supportPhone ?? null };
}
