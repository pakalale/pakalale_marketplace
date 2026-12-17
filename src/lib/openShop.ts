import type { OrderPaymentMethod, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { invalidateCache } from "@/lib/cache";
import { MARKET_WHERE } from "@/lib/markets";

/**
 * Opening a shop after signing up as a seller: the three "Open your shop"
 * steps (your shop, location, payments) arrive here together at the end, so a
 * half-finished shop never shows to buyers.
 */

export const PAYMENT_METHODS = ["Cash", "AirtelMoney", "MtnMomo", "ZamtelKwacha"] as const;
export type OpenPaymentMethod = (typeof PAYMENT_METHODS)[number];

export class OpenShopError extends Error {
  constructor(message: string, public status = 400, public code?: string) {
    super(message);
  }
}

/**
 * Stall, then "how to find you", in the one address column (no migration).
 * " · " reads well wherever the address is shown, and splits back apart for editing.
 */
const ADDRESS_JOIN = " · ";
export function joinAddress(stall: string, directions: string) {
  return directions ? `${stall}${ADDRESS_JOIN}${directions}` : stall;
}

export function splitAddress(address: string | null | undefined) {
  const value = address ?? "";
  const at = value.indexOf(ADDRESS_JOIN);
  return at === -1 ? { stall: value, directions: "" } : { stall: value.slice(0, at), directions: value.slice(at + ADDRESS_JOIN.length) };
}

/** "097 123 4567", "+260971234567" → "+260971234567"; null if not a Zambian mobile number. */
export function normalizeZambianMobile(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const digits = raw.replace(/\D/g, "");
  const local = digits.startsWith("260") ? digits.slice(3) : digits.startsWith("0") ? digits.slice(1) : digits;
  return /^[79]\d{8}$/.test(local) ? `+260${local}` : null;
}

export async function openShopContext(userId: string) {
  const [user, shop, categories] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { firstName: true, lastName: true, phone: true, role: true } }),
    prisma.shop.findFirst({ where: { ownerId: userId }, select: { id: true, name: true } }),
    prisma.category.findMany({ where: { parentId: null, isActive: true }, orderBy: { position: "asc" }, select: { name: true } }),
  ]);
  return {
    hasShop: Boolean(shop),
    shop,
    canOpen: user?.role === "ShopOwner" && !shop,
    name: user ? `${user.firstName} ${user.lastName}`.trim() : "",
    phone: user?.phone ?? "",
    categories: categories.map((c) => c.name),
  };
}

interface OpenInput {
  name?: unknown;
  specialties?: unknown;
  description?: unknown;
  logoUrl?: unknown;
  marketId?: unknown;
  stall?: unknown;
  directions?: unknown;
  lat?: unknown;
  lng?: unknown;
  payments?: unknown;
}

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export async function openShop(userId: string, input: OpenInput) {
  const name = text(input.name).replace(/\s+/g, " ");
  if (name.length < 2) throw new OpenShopError("Give your shop a name");
  if (name.length > 60) throw new OpenShopError("Use a shorter shop name (60 letters at most)");

  const ctx = await openShopContext(userId);
  if (ctx.hasShop) throw new OpenShopError("You already have a shop", 409, "HAS_SHOP");
  if (!ctx.canOpen) throw new OpenShopError("Only seller accounts can open a shop", 403);

  const picked = Array.isArray(input.specialties) ? [...new Set(input.specialties.filter((s): s is string => typeof s === "string"))] : [];
  if (picked.length === 0) throw new OpenShopError("Pick what you sell");
  if (picked.length > 3) throw new OpenShopError("Pick up to 3");
  if (picked.some((s) => !ctx.categories.includes(s))) throw new OpenShopError("Pick from the list");

  const description = text(input.description);
  if (description.length > 500) throw new OpenShopError("Keep About your shop under 500 letters");

  const logoUrl = text(input.logoUrl);
  if (logoUrl && !/^https:\/\/res\.cloudinary\.com\//.test(logoUrl)) throw new OpenShopError("Add the logo again");

  const marketId = text(input.marketId);
  const market = marketId
    ? await prisma.location.findFirst({ where: { ...MARKET_WHERE, id: marketId }, select: { id: true, name: true } }).catch(() => null)
    : null;
  if (!market) throw new OpenShopError("Pick your market");

  const stall = text(input.stall).replace(/\s*·\s*/g, " ");
  if (!stall) throw new OpenShopError("Add your stall or shop number");
  if (stall.length > 40) throw new OpenShopError("Keep the stall number short");
  const directions = text(input.directions).replace(/\s+/g, " ");
  if (directions.length > 120) throw new OpenShopError("Keep How to find you under 120 letters");

  // The pin is optional: without it the setup list keeps "Location and map pin" open.
  const lat = typeof input.lat === "number" && Number.isFinite(input.lat) ? input.lat : null;
  const lng = typeof input.lng === "number" && Number.isFinite(input.lng) ? input.lng : null;
  if ((lat === null) !== (lng === null)) throw new OpenShopError("Place the pin again");
  // Roughly Zambia's borders: catches a pin dropped in the sea by a slip.
  if (lat !== null && lng !== null && (lat < -18.2 || lat > -8.1 || lng < 21.9 || lng > 33.8)) {
    throw new OpenShopError("Put the pin on your market");
  }

  const rows: Prisma.ShopPaymentMethodCreateManyShopInput[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(input.payments) ? input.payments : []) {
    if (!raw || typeof raw !== "object") continue;
    const p = raw as { method?: unknown; number?: unknown; accountName?: unknown };
    const method = PAYMENT_METHODS.find((m) => m === p.method);
    if (!method || seen.has(method)) continue;
    seen.add(method);
    if (method === "Cash") {
      rows.push({ method: "Cash" as OrderPaymentMethod });
      continue;
    }
    const number = normalizeZambianMobile(p.number);
    if (!number) throw new OpenShopError("Check the mobile money number: 9 digits after +260", 400, `NUMBER_${method}`);
    const accountName = text(p.accountName).slice(0, 120) || ctx.name;
    rows.push({ method: method as OrderPaymentMethod, accountNumber: number, accountName });
  }
  if (rows.length === 0) throw new OpenShopError("Turn on at least one way to pay");

  const firstMobile = rows.find((r) => r.accountNumber)?.accountNumber ?? null;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, phone: true } });
  const shop = await prisma.$transaction(async (tx) => {
    // Re-checked inside the write so a double tap can't open two shops.
    const existing = await tx.shop.findFirst({ where: { ownerId: userId }, select: { id: true } });
    if (existing) throw new OpenShopError("You already have a shop", 409, "HAS_SHOP");
    return tx.shop.create({
      data: {
        ownerId: userId,
        name,
        description,
        specialties: picked,
        profileImageUrl: logoUrl || null,
        locationId: market.id,
        physicalAddress: joinAddress(stall, directions),
        latitude: lat,
        longitude: lng,
        status: "Pending",
        contactPhone: user?.phone || firstMobile || "",
        contactEmail: user?.email ?? "",
        paymentMethods: { createMany: { data: rows } },
      },
      select: { id: true, name: true },
    });
  });

  invalidateCache("shops:");
  invalidateCache("loc:");
  invalidateCache("discover:");
  return { shop: { ...shop, market: market.name } };
}
