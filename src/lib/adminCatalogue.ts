import type { BannerStatus, LocationStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { invalidateCache } from "@/lib/cache";
import { createBulkNotifications, createNotification } from "@/lib/notifications";
import { LIVE_SHOP } from "@/lib/discover";
import { parseRange } from "@/lib/openingHours";

/** Admin: markets, categories, deals and banners, broadcasts. */

export class CatalogueError extends Error {
  constructor(message: string, public status = 400, public field?: string) {
    super(message);
  }
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");

function slugify(name: string) {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "item";
}

async function uniqueSlug(base: string, taken: (slug: string) => Promise<boolean>) {
  let slug = base;
  for (let n = 2; await taken(slug); n++) slug = `${base}-${n}`;
  return slug;
}

function forgetDiscover() {
  invalidateCache("discover:");
  invalidateCache("loc:");
  invalidateCache("banner:");
  invalidateCache("shops:");
}

/* --------------------------------------------------------------- markets */

export async function marketsAdmin() {
  const [areas, clusters] = await Promise.all([
    prisma.location.findMany({
      where: { locationType: "Area" },
      orderBy: { name: "asc" },
      select: { id: true, name: true, slug: true, status: true, hours: true, latitude: true, longitude: true, image: true, parent: { select: { id: true, name: true } }, shops: { where: LIVE_SHOP, select: { id: true } } },
    }),
    prisma.location.findMany({ where: { locationType: "Cluster" }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return {
    markets: areas.map((m) => ({
      id: m.id,
      name: m.name,
      slug: m.slug,
      status: m.status,
      area: m.parent?.name ?? null,
      areaId: m.parent?.id ?? null,
      shops: m.shops.length,
      hours: m.hours,
      pin: m.latitude != null && m.longitude != null ? { lat: m.latitude, lng: m.longitude } : null,
      image: m.image || null,
    })),
    areas: clusters,
  };
}

const STATUSES: LocationStatus[] = ["Active", "ComingSoon", "Inactive"];

function marketInput(input: Record<string, unknown>) {
  const name = text(input.name, 80);
  if (name.length < 2) throw new CatalogueError("Give the market a name", 400, "name");
  const hours = text(input.hours, 80);
  // Buyers see Open now / Closed from this, so it must read as one range.
  if (hours && !parseRange(hours)) throw new CatalogueError("Write the hours like 07:00 to 18:00", 400, "hours");
  const status = STATUSES.find((s) => s === input.status) ?? "Active";
  const pin = input.pin as { lat?: unknown; lng?: unknown } | null | undefined;
  let lat: number | null = null;
  let lng: number | null = null;
  if (pin && typeof pin.lat === "number" && typeof pin.lng === "number") {
    if (pin.lat < -18.2 || pin.lat > -8.1 || pin.lng < 21.9 || pin.lng > 33.8) throw new CatalogueError("Put the pin in Zambia", 400, "pin");
    lat = pin.lat;
    lng = pin.lng;
  }
  return { name, hours, status, latitude: lat, longitude: lng };
}

export async function saveMarket(id: string | null, input: Record<string, unknown>) {
  const data = marketInput(input);
  const areaId = text(input.areaId, 40);
  const area = areaId ? await prisma.location.findFirst({ where: { id: areaId, locationType: "Cluster" }, select: { id: true, province: true, name: true } }).catch(() => null) : null;
  if (id) {
    const existing = await prisma.location.findFirst({ where: { id, locationType: "Area" }, select: { id: true } });
    if (!existing) throw new CatalogueError("Market not found", 404);
    await prisma.location.update({ where: { id }, data: { ...data, ...(area ? { parentLocationId: area.id, cluster: area.name } : {}) } });
  } else {
    if (!area) throw new CatalogueError("Pick the area it's in", 400, "areaId");
    const slug = await uniqueSlug(slugify(data.name), async (s) => Boolean(await prisma.location.findUnique({ where: { slug: s }, select: { id: true } })));
    await prisma.location.create({ data: { ...data, slug, description: "", locationType: "Area", parentLocationId: area.id, cluster: area.name, province: area.province } });
  }
  forgetDiscover();
  return marketsAdmin();
}

/* ------------------------------------------------------------- categories */

export async function categoriesAdmin() {
  const [top, counts] = await Promise.all([
    prisma.category.findMany({
      where: { parentId: null },
      orderBy: { position: "asc" },
      select: { id: true, name: true, slug: true, isActive: true, searchWords: true, position: true, children: { orderBy: { position: "asc" }, select: { id: true, name: true, isActive: true } } },
    }),
    prisma.product.groupBy({ by: ["categoryId"], _count: { _all: true }, where: { categoryId: { not: null } } }),
  ]);
  const byCat = new Map(counts.map((c) => [c.categoryId!, c._count._all]));
  return {
    categories: top.map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      active: c.isActive,
      searchWords: c.searchWords,
      products: (byCat.get(c.id) ?? 0) + c.children.reduce((n, ch) => n + (byCat.get(ch.id) ?? 0), 0),
      children: c.children.map((ch) => ({ id: ch.id, name: ch.name, products: byCat.get(ch.id) ?? 0 })),
    })),
  };
}

async function categorySlug(name: string) {
  return uniqueSlug(slugify(name), async (s) => Boolean(await prisma.category.findUnique({ where: { slug: s }, select: { id: true } })));
}

export async function addCategory(input: Record<string, unknown>) {
  const name = text(input.name, 80);
  if (name.length < 2) throw new CatalogueError("Give it a name", 400, "name");
  const last = await prisma.category.findFirst({ where: { parentId: null }, orderBy: { position: "desc" }, select: { position: true } });
  await prisma.category.create({ data: { name, slug: await categorySlug(name), position: (last?.position ?? 0) + 1 } });
  forgetDiscover();
  return categoriesAdmin();
}

/** Name, search words, on or off, and the sub-categories (new, renamed, removed). */
export async function saveCategory(id: string, input: Record<string, unknown>) {
  const cat = await prisma.category.findFirst({ where: { id, parentId: null }, select: { id: true, children: { select: { id: true, name: true } } } });
  if (!cat) throw new CatalogueError("Category not found", 404);
  const name = text(input.name, 80);
  if (name.length < 2) throw new CatalogueError("Give it a name", 400, "name");
  const searchWords = (Array.isArray(input.searchWords) ? input.searchWords : [])
    .map((w) => text(w, 40).toLowerCase())
    .filter(Boolean)
    .slice(0, 30);
  const wanted = (Array.isArray(input.children) ? input.children : [])
    .map((c) => (c && typeof c === "object" ? { id: typeof (c as { id?: unknown }).id === "string" ? ((c as { id: string }).id as string) : null, name: text((c as { name?: unknown }).name, 80) } : null))
    .filter((c): c is { id: string | null; name: string } => Boolean(c && c.name));
  const keep = new Set(wanted.map((c) => c.id).filter(Boolean));
  const removed = cat.children.filter((c) => !keep.has(c.id));
  if (removed.length) {
    const used = await prisma.product.groupBy({ by: ["categoryId"], where: { categoryId: { in: removed.map((r) => r.id) } }, _count: { _all: true } });
    const busy = removed.find((r) => used.some((u) => u.categoryId === r.id));
    if (busy) throw new CatalogueError(`"${busy.name}" has products. Move them to another sub-category first.`, 409, "children");
  }
  await prisma.$transaction(async (tx) => {
    await tx.category.update({ where: { id }, data: { name, searchWords, isActive: input.active !== false } });
    if (removed.length) await tx.category.deleteMany({ where: { id: { in: removed.map((r) => r.id) } } });
    for (const [i, c] of wanted.entries()) {
      if (c.id && cat.children.some((x) => x.id === c.id)) await tx.category.update({ where: { id: c.id }, data: { name: c.name, position: i } });
      else await tx.category.create({ data: { name: c.name, slug: await categorySlug(`${name} ${c.name}`), parentId: id, position: i } });
    }
  });
  forgetDiscover();
  return categoriesAdmin();
}

/** Up or down one place in the order buyers see. */
export async function moveCategory(id: string, direction: "up" | "down") {
  const list = await prisma.category.findMany({ where: { parentId: null }, orderBy: { position: "asc" }, select: { id: true } });
  const i = list.findIndex((c) => c.id === id);
  const j = direction === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= list.length) return categoriesAdmin();
  [list[i], list[j]] = [list[j], list[i]];
  await prisma.$transaction(list.map((c, n) => prisma.category.update({ where: { id: c.id }, data: { position: n } })));
  forgetDiscover();
  return categoriesAdmin();
}

/* ---------------------------------------------------------------- banners */

/** A date in Lusaka, YYYY-MM-DD, as the moment that day starts. */
const lusakaDay = (date: string) => new Date(`${date}T00:00:00+02:00`);

export async function bannersAdmin() {
  const [rows, categories] = await Promise.all([
    prisma.banner.findMany({ orderBy: { startsAt: "desc" }, take: 50, select: { id: true, title: true, subtitle: true, categoryIds: true, status: true, startsAt: true, endsAt: true } }),
    prisma.category.findMany({ where: { parentId: null, isActive: true }, orderBy: { position: "asc" }, select: { id: true, name: true } }),
  ]);
  const now = Date.now();
  return {
    banners: rows.map((b) => ({
      id: b.id,
      title: b.title,
      subtitle: b.subtitle,
      categoryIds: b.categoryIds,
      startsAt: b.startsAt.toISOString(),
      endsAt: b.endsAt.toISOString(),
      // What buyers see right now, from the saved status and the dates.
      state: b.status === "Draft" ? "draft" : b.status === "Stopped" ? "stopped" : b.endsAt.getTime() <= now ? "ended" : b.startsAt.getTime() > now ? "scheduled" : "live",
    })),
    categories,
  };
}

export async function saveBanner(id: string | null, input: Record<string, unknown>, adminId: string) {
  const title = text(input.title, 60);
  if (title.length < 3) throw new CatalogueError("Give the banner a title", 400, "title");
  const subtitle = text(input.subtitle, 60);
  const starts = typeof input.starts === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.starts) ? input.starts : null;
  const ends = typeof input.ends === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.ends) ? input.ends : null;
  if (!starts) throw new CatalogueError("Pick the first day", 400, "starts");
  if (!ends) throw new CatalogueError("Pick the last day", 400, "ends");
  if (ends < starts) throw new CatalogueError("The last day can't be before the first", 400, "ends");
  const startsAt = lusakaDay(starts);
  // Runs to the end of the last day.
  const endsAt = new Date(lusakaDay(ends).getTime() + 86_400_000);
  const valid = await prisma.category.findMany({ where: { id: { in: (Array.isArray(input.categoryIds) ? input.categoryIds : []).filter((c): c is string => typeof c === "string") } }, select: { id: true } });
  const action: BannerStatus | undefined = input.action === "publish" ? "Published" : input.action === "stop" ? "Stopped" : input.action === "draft" ? "Draft" : undefined;
  if (action === "Published" && endsAt.getTime() <= Date.now()) throw new CatalogueError("That banner would already be over. Pick a later last day.", 400, "ends");
  const data = { title, subtitle, startsAt, endsAt, categoryIds: valid.map((c) => c.id), ...(action ? { status: action } : {}) };
  if (id) {
    const found = await prisma.banner.findUnique({ where: { id }, select: { id: true } });
    if (!found) throw new CatalogueError("Banner not found", 404);
    await prisma.banner.update({ where: { id }, data });
  } else {
    await prisma.banner.create({ data: { ...data, status: action ?? "Draft", createdById: adminId } });
  }
  invalidateCache("banner:");
  return bannersAdmin();
}

/* ------------------------------------------------------------- broadcasts */

export type Audience = "shop_owners" | "buyers" | "everyone";

async function audienceIds(audience: Audience, marketIds: string[]) {
  const markets = marketIds.length ? await prisma.location.findMany({ where: { id: { in: marketIds } }, select: { id: true, slug: true, name: true } }) : [];
  const keys = markets.flatMap((m) => [m.slug, m.name]);
  const ids = new Set<string>();
  if (audience !== "buyers") {
    const owners = await prisma.user.findMany({
      where: { role: "ShopOwner", status: "Active", ...(markets.length ? { shops: { some: { locationId: { in: markets.map((m) => m.id) } } } } : {}) },
      select: { id: true },
    });
    owners.forEach((o) => ids.add(o.id));
  }
  if (audience !== "shop_owners") {
    // A buyer's market is the nearest market they chose.
    const buyers = await prisma.user.findMany({ where: { role: "Customer", status: "Active", ...(markets.length ? { location: { in: keys } } : {}) }, select: { id: true } });
    buyers.forEach((b) => ids.add(b.id));
  }
  return [...ids];
}

export async function broadcastsAdmin() {
  const [sent, markets] = await Promise.all([
    prisma.broadcast.findMany({ where: { status: "Sent" }, orderBy: { sentAt: "desc" }, take: 10, select: { id: true, message: true, audience: true, sentAt: true, recipientCount: true } }),
    prisma.location.findMany({ where: { locationType: "Area", status: { not: "Inactive" } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return { sent: sent.map((b) => ({ ...b, sentAt: b.sentAt?.toISOString() ?? null })), markets };
}

function broadcastInput(input: Record<string, unknown>) {
  const audience = (["shop_owners", "buyers", "everyone"] as Audience[]).find((a) => a === input.audience);
  if (!audience) throw new CatalogueError("Pick who gets it", 400, "audience");
  const message = typeof input.message === "string" ? input.message.trim() : "";
  if (message.length < 10) throw new CatalogueError("Write the message (10 letters at least)", 400, "message");
  if (message.length > 480) throw new CatalogueError("Keep it under 480 letters", 400, "message");
  const marketIds = (Array.isArray(input.marketIds) ? input.marketIds : []).filter((m): m is string => typeof m === "string").slice(0, 50);
  return { audience, message, marketIds };
}

export async function countAudience(input: Record<string, unknown>) {
  const audience = (["shop_owners", "buyers", "everyone"] as Audience[]).find((a) => a === input.audience) ?? "everyone";
  const marketIds = (Array.isArray(input.marketIds) ? input.marketIds : []).filter((m): m is string => typeof m === "string");
  return { count: (await audienceIds(audience, marketIds)).length };
}

const AUDIENCE_DB = { shop_owners: "ShopOwners", buyers: "Buyers", everyone: "Everyone" } as const;

/** Sends now, as a notification and a push. Only to the admin when `testTo` is given. */
export async function sendBroadcast(input: Record<string, unknown>, adminId: string, testTo?: string) {
  const { audience, message, marketIds } = broadcastInput(input);
  const content = { type: "system" as const, title: "Pakalale", message };
  if (testTo) {
    await createNotification({ userId: testTo, ...content, title: "Pakalale (test)" });
    return { sent: 1 };
  }
  const ids = await audienceIds(audience, marketIds);
  if (ids.length === 0) throw new CatalogueError("Nobody matches. Pick more markets or another group.", 400, "audience");
  const row = await prisma.broadcast.create({
    data: { audience: AUDIENCE_DB[audience], locationIds: marketIds, channels: ["Push"], message, status: "Sending", createdById: adminId },
    select: { id: true },
  });
  for (let i = 0; i < ids.length; i += 500) await createBulkNotifications(ids.slice(i, i + 500), { ...content, relatedId: row.id });
  await prisma.broadcast.update({ where: { id: row.id }, data: { status: "Sent", sentAt: new Date(), recipientCount: ids.length } });
  return { sent: ids.length, id: row.id };
}
