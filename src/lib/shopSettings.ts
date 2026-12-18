import type { OrderPaymentMethod, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { invalidateCache } from "@/lib/cache";
import { MARKET_WHERE } from "@/lib/markets";
import { SHOP_DAYS, type ShopDay } from "@/lib/shopHours";
import { readShopWeek, clock, lusakaNow } from "@/lib/openingHours";
import { PAYMENT_METHODS, joinAddress, normalizeZambianMobile, splitAddress } from "@/lib/openShop";

/** Shop settings: one read for every section, and one save per section. */

export class ShopSettingsError extends Error {
  constructor(message: string, public status = 400, public field?: string) {
    super(message);
  }
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

async function ownShop(ownerId: string) {
  const shop = await prisma.shop.findFirst({ where: { ownerId }, select: { id: true, specialties: true } });
  if (!shop) throw new ShopSettingsError("Open your shop first", 404);
  return shop;
}

function forget(shopId: string, ownerId: string) {
  invalidateCache("shops:");
  invalidateCache("shop:");
  invalidateCache("discover:");
  invalidateCache("loc:");
  invalidateCache(`profile:${ownerId}`);
  void shopId;
}

export interface WeekDay {
  day: ShopDay;
  closed: boolean;
  open: string;
  close: string;
}

export async function shopSettings(ownerId: string) {
  const shop = await prisma.shop.findFirst({
    where: { ownerId },
    select: {
      id: true,
      name: true,
      description: true,
      specialties: true,
      profileImageUrl: true,
      coverImageUrl: true,
      contactPhone: true,
      contactEmail: true,
      contactWhatsapp: true,
      locationId: true,
      physicalAddress: true,
      latitude: true,
      longitude: true,
      hours: true,
      status: true,
      location: { select: { name: true } },
      paymentMethods: { select: { method: true, accountNumber: true, accountName: true, isActive: true } },
      specialDays: { where: { date: { gte: new Date(`${lusakaNow().date}T00:00:00Z`) } }, orderBy: { date: "asc" }, select: { id: true, date: true, label: true, isClosed: true, opensAt: true, closesAt: true } },
      owner: { select: { firstName: true, lastName: true } },
    },
  });
  if (!shop) return { shop: null };
  const categories = await prisma.category.findMany({ where: { parentId: null, isActive: true }, orderBy: { position: "asc" }, select: { name: true } });
  const week = readShopWeek(shop.hours);
  const { stall, directions } = splitAddress(shop.physicalAddress);
  return {
    shop: {
      id: shop.id,
      name: shop.name,
      description: shop.description,
      specialties: shop.specialties,
      logo: shop.profileImageUrl,
      cover: shop.coverImageUrl,
      contactPhone: shop.contactPhone,
      contactEmail: shop.contactEmail,
      contactWhatsapp: shop.contactWhatsapp,
      marketId: shop.locationId,
      marketName: shop.location?.name ?? null,
      stall,
      directions,
      pin: shop.latitude != null && shop.longitude != null ? { lat: shop.latitude, lng: shop.longitude } : null,
      // Null until the shop sets its hours: the page starts from a usual week then.
      week: week ? week.map((d) => ({ day: d.day, closed: d.closed, open: d.closed ? "08:00" : clock(d.open), close: d.closed ? "18:00" : clock(d.close) })) : null,
      specialDays: shop.specialDays.map((d) => ({ id: d.id, date: d.date.toISOString().slice(0, 10), label: d.label, isClosed: d.isClosed, opensAt: d.opensAt, closesAt: d.closesAt })),
      // Switched-off rows come too: turning a network back on offers its old number.
      payments: shop.paymentMethods.map((p) => ({ method: p.method, number: p.accountNumber, accountName: p.accountName, active: p.isActive })),
      ownerName: `${shop.owner.firstName} ${shop.owner.lastName}`.trim(),
    },
    categories: categories.map((c) => c.name),
  };
}

export async function saveProfile(ownerId: string, input: Record<string, unknown>) {
  const shop = await ownShop(ownerId);
  const name = text(input.name).replace(/\s+/g, " ");
  if (name.length < 2) throw new ShopSettingsError("Give your shop a name", 400, "name");
  if (name.length > 60) throw new ShopSettingsError("Use a shorter shop name (60 letters at most)", 400, "name");
  const description = text(input.description);
  if (description.length > 500) throw new ShopSettingsError("Keep About your shop under 500 letters", 400, "description");

  const categories = (await prisma.category.findMany({ where: { parentId: null, isActive: true }, select: { name: true } })).map((c) => c.name);
  const picked = Array.isArray(input.specialties) ? [...new Set(input.specialties.filter((s): s is string => typeof s === "string" && s.trim() !== ""))] : [];
  if (picked.length === 0) throw new ShopSettingsError("Pick what you sell", 400, "specialties");
  if (picked.length > 3) throw new ShopSettingsError("Pick up to 3", 400, "specialties");
  // Older shops typed their own; those can stay, new ones come from the list.
  if (picked.some((s) => !categories.includes(s) && !shop.specialties.includes(s))) throw new ShopSettingsError("Pick from the list", 400, "specialties");

  const image = (v: unknown, field: string) => {
    const url = text(v);
    if (url && !/^https:\/\/res\.cloudinary\.com\//.test(url)) throw new ShopSettingsError("Add the photo again", 400, field);
    return url || null;
  };
  const phoneRaw = text(input.contactPhone);
  const contactPhone = phoneRaw ? normalizeZambianMobile(phoneRaw) : "";
  if (contactPhone === null) throw new ShopSettingsError("Check the number: 9 digits after +260", 400, "contactPhone");
  const whatsappRaw = text(input.contactWhatsapp);
  const contactWhatsapp = whatsappRaw ? normalizeZambianMobile(whatsappRaw) : null;
  if (whatsappRaw && !contactWhatsapp) throw new ShopSettingsError("Check the number: 9 digits after +260", 400, "contactWhatsapp");
  const contactEmail = text(input.contactEmail).toLowerCase();
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) throw new ShopSettingsError("Check the email", 400, "contactEmail");

  await prisma.shop.update({
    where: { id: shop.id },
    data: {
      name,
      description,
      specialties: picked,
      profileImageUrl: image(input.logo, "logo"),
      coverImageUrl: image(input.cover, "cover"),
      contactPhone,
      contactWhatsapp,
      contactEmail,
    },
  });
  forget(shop.id, ownerId);
}

export async function saveLocation(ownerId: string, input: Record<string, unknown>) {
  const shop = await ownShop(ownerId);
  const marketId = text(input.marketId);
  const market = marketId ? await prisma.location.findFirst({ where: { ...MARKET_WHERE, id: marketId }, select: { id: true } }).catch(() => null) : null;
  if (!market) throw new ShopSettingsError("Pick your market", 400, "market");
  const stall = text(input.stall).replace(/\s*·\s*/g, " ");
  if (!stall) throw new ShopSettingsError("Add your stall or shop number", 400, "stall");
  if (stall.length > 40) throw new ShopSettingsError("Keep the stall number short", 400, "stall");
  const directions = text(input.directions).replace(/\s+/g, " ");
  if (directions.length > 120) throw new ShopSettingsError("Keep How to find you under 120 letters", 400, "directions");
  const pin = input.pin as { lat?: unknown; lng?: unknown } | null | undefined;
  let lat: number | null = null;
  let lng: number | null = null;
  if (pin) {
    if (typeof pin.lat !== "number" || typeof pin.lng !== "number" || !Number.isFinite(pin.lat) || !Number.isFinite(pin.lng)) throw new ShopSettingsError("Place the pin again", 400, "pin");
    if (pin.lat < -18.2 || pin.lat > -8.1 || pin.lng < 21.9 || pin.lng > 33.8) throw new ShopSettingsError("Put the pin on your market", 400, "pin");
    lat = pin.lat;
    lng = pin.lng;
  }
  await prisma.shop.update({ where: { id: shop.id }, data: { locationId: market.id, physicalAddress: joinAddress(stall, directions), latitude: lat, longitude: lng } });
  forget(shop.id, ownerId);
}

export async function saveHours(ownerId: string, input: unknown) {
  const shop = await ownShop(ownerId);
  const rows = Array.isArray(input) ? input : [];
  const hours: Record<string, { open: string; close: string; closed: boolean }> = {};
  for (const day of SHOP_DAYS) {
    const row = rows.find((r): r is WeekDay => r && typeof r === "object" && (r as WeekDay).day === day);
    if (!row) throw new ShopSettingsError("Set every day", 400, day);
    if (row.closed) {
      hours[day] = { open: "08:00", close: "18:00", closed: true };
      continue;
    }
    if (!TIME.test(row.open) || !TIME.test(row.close)) throw new ShopSettingsError("Use times like 08:00", 400, day);
    if (row.close <= row.open) throw new ShopSettingsError("Closing time must be after opening time", 400, day);
    hours[day] = { open: row.open, close: row.close, closed: false };
  }
  if (Object.values(hours).every((h) => h.closed)) throw new ShopSettingsError("Open at least one day, or buyers can't collect", 400, "week");
  await prisma.shop.update({ where: { id: shop.id }, data: { hours: hours as Prisma.InputJsonValue } });
  forget(shop.id, ownerId);
}

export async function addSpecialDay(ownerId: string, input: Record<string, unknown>) {
  const shop = await ownShop(ownerId);
  const date = text(input.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) throw new ShopSettingsError("Pick a date", 400, "date");
  const today = lusakaNow().date;
  if (date < today) throw new ShopSettingsError("Pick today or a later date", 400, "date");
  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCFullYear(limit.getUTCFullYear() + 1);
  if (new Date(`${date}T00:00:00Z`) > limit) throw new ShopSettingsError("Pick a date within the next year", 400, "date");
  const label = text(input.label).slice(0, 80);
  const isClosed = input.isClosed !== false;
  const opensAt = isClosed ? null : text(input.opensAt);
  const closesAt = isClosed ? null : text(input.closesAt);
  if (!isClosed && (!TIME.test(opensAt!) || !TIME.test(closesAt!))) throw new ShopSettingsError("Use times like 08:00", 400, "time");
  if (!isClosed && closesAt! <= opensAt!) throw new ShopSettingsError("Closing time must be after opening time", 400, "time");
  const upcoming = await prisma.shopSpecialDay.count({ where: { shopId: shop.id, date: { gte: new Date(`${today}T00:00:00Z`) } } });
  if (upcoming >= 30) throw new ShopSettingsError("You have 30 special days coming up. Remove one first.", 400, "date");
  const at = new Date(`${date}T00:00:00Z`);
  await prisma.shopSpecialDay.upsert({
    where: { shopId_date: { shopId: shop.id, date: at } },
    create: { shopId: shop.id, date: at, label, isClosed, opensAt, closesAt },
    update: { label, isClosed, opensAt, closesAt },
  });
  forget(shop.id, ownerId);
}

export async function removeSpecialDay(ownerId: string, id: string) {
  const shop = await ownShop(ownerId);
  await prisma.shopSpecialDay.deleteMany({ where: { id, shopId: shop.id } });
  forget(shop.id, ownerId);
}

export async function savePayments(ownerId: string, input: unknown) {
  const shop = await ownShop(ownerId);
  const list = Array.isArray(input) ? input : [];
  const chosen = new Map<OrderPaymentMethod, { accountNumber: string | null; accountName: string | null }>();
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const p = raw as { method?: unknown; number?: unknown; accountName?: unknown };
    const method = PAYMENT_METHODS.find((m) => m === p.method);
    if (!method || chosen.has(method as OrderPaymentMethod)) continue;
    if (method === "Cash") {
      chosen.set("Cash", { accountNumber: null, accountName: null });
      continue;
    }
    const number = normalizeZambianMobile(p.number);
    if (!number) throw new ShopSettingsError("Check the number: 9 digits after +260", 400, method);
    chosen.set(method as OrderPaymentMethod, { accountNumber: number, accountName: text(p.accountName).slice(0, 120) || null });
  }
  if (chosen.size === 0) throw new ShopSettingsError("Turn on at least one way to pay", 400, "payments");
  await prisma.$transaction([
    // Switched-off methods stay as rows, inactive, so their numbers come back if turned on again.
    prisma.shopPaymentMethod.updateMany({ where: { shopId: shop.id, method: { notIn: [...chosen.keys()] } }, data: { isActive: false } }),
    ...[...chosen.entries()].map(([method, v]) =>
      prisma.shopPaymentMethod.upsert({
        where: { shopId_method: { shopId: shop.id, method } },
        create: { shopId: shop.id, method, ...v, isActive: true },
        update: { ...v, isActive: true },
      })
    ),
  ]);
  forget(shop.id, ownerId);
}
