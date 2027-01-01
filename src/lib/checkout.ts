import { Prisma } from "@prisma/client";
import { countsStock, UNCOUNTED_MAX } from "@/lib/stockCount";
import { LIVE_SHOP, activePromotions } from "@/lib/discover";
import { formatDate } from "@/lib/format";
import { lusakaNow, clock, parseClock, readShopWeek, shopStatus, type DayHours, type HoursStatus, type SpecialDay } from "@/lib/openingHours";
import { prisma } from "@/lib/prisma";
import { CONFIRM_WITHIN_MS } from "@/lib/replyLimit";
import { SHOP_DAYS } from "@/lib/shopHours";
import { getShopsAvailability, redactShopContact } from "@/lib/shopAvailability";

/**
 * The cart and checkout, server side (BACKEND_TODO B4, B5, B39).
 *
 * The cart lives in the browser, so its prices and stock can be stale. Every
 * time the cart or checkout opens, and again when orders are placed, the lines
 * are checked here against the products as they are now. Nothing changes
 * silently: the cart shows what changed and why ("Only 1 left. We changed it
 * from 2 to 1"), and placing orders refuses lines that changed since the
 * buyer last saw them.
 */

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The collect-day chips: the next days when every shop in the cart is open. */
const COLLECT_CHOICES = 3;
const COLLECT_LOOKAHEAD_DAYS = 14;
/** Today is offered only if the shops stay open this long after the order: an hour to confirm, then time to come. */
const TODAY_MARGIN_MIN = 90;
const MAX_LINES = 60;
const MAX_QUANTITY = 999;

export interface CartLineInput {
  productId: string;
  variantId: string | null;
  quantity: number;
}

export function readCartLines(value: unknown): CartLineInput[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_LINES) return null;
  const lines: CartLineInput[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") return null;
    const { productId, variantId, quantity } = raw as Record<string, unknown>;
    if (typeof productId !== "string" || !UUID.test(productId)) return null;
    if (variantId !== undefined && variantId !== null && (typeof variantId !== "string" || !UUID.test(variantId))) return null;
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) return null;
    lines.push({ productId: productId.toLowerCase(), variantId: typeof variantId === "string" ? variantId.toLowerCase() : null, quantity });
  }
  return lines;
}

export const lineKey = (line: { productId: string; variantId: string | null | undefined }) => `${line.productId}:${line.variantId ?? ""}`;

/**
 * What a line can be bought as now.
 * - ok: as it is in the cart
 * - reduced: fewer left than the cart holds; `quantity` is what can be bought
 * - sold_out: none left (of this version)
 * - choose: the product now has options (or the chosen one is gone), so the buyer picks again
 * - unavailable: the shop switched it off, or it is no longer on Pakalale
 */
export type LineState = "ok" | "reduced" | "sold_out" | "choose" | "unavailable";

export interface CheckedLine {
  key: string;
  productId: string;
  variantId: string | null;
  state: LineState;
  /** What can be ordered: the cart's quantity, fewer, or 0. */
  quantity: number;
  name: string;
  slug: string | null;
  photo: string | null;
  price: number;
  wasPrice: number | null;
  stock: number;
  /** Sold without a stock count; `stock` is then only the most one line can hold. */
  uncounted: boolean;
  variantLabel: string | null;
  /** "Brown · Size 40", for the cart line. */
  variantText: string | null;
  hasOptions: boolean;
}

export interface CheckedShop {
  id: string;
  name: string;
  logo: string | null;
  verified: boolean;
  market: { name: string; slug: string } | null;
  address: string | null;
  /** "Open until 18:00", "Opens 09:00", "Closed today"; null when hours were never set. */
  status: HoursStatus | null;
  /** "Open today until 18:00" for the pickup card. */
  today: string | null;
  /** When it opens next, if it is closed now: its hour to confirm starts then. */
  opensAt: string | null;
  /** Whether it takes orders now. */
  trading: boolean;
  reason: string | null;
}

export interface CollectDay {
  /** YYYY-MM-DD in Lusaka. */
  date: string;
  label: string;
}

export interface CartCheck {
  lines: CheckedLine[];
  shops: CheckedShop[];
  /** Empty when no day in the next two weeks has every shop open. */
  collectDays: CollectDay[];
}

interface ProductOption {
  name: string;
  value: string;
}

function readOptions(json: unknown): ProductOption[] {
  if (!Array.isArray(json)) return [];
  return json.filter((o): o is ProductOption => typeof o === "object" && o !== null && typeof o.name === "string" && typeof o.value === "string");
}

/** "Brown · Size 40": a colour reads by itself, other options with their name ("Size (EU)" → "Size"). */
export function variantText(options: ProductOption[], fallback: string): string {
  if (!options.length) return fallback;
  return options
    .map((o) => (/colou?r/i.test(o.name) ? o.value : `${o.name.replace(/\s*\(.*?\)\s*/g, " ").trim()} ${o.value}`))
    .join(" · ");
}

/* ------------------------------------------------------------ Opening days */

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function weekdayOf(date: string) {
  // 2026-12-14 is a Monday; SHOP_DAYS starts on Monday.
  const index = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
  return SHOP_DAYS[index];
}

type DayOpen = { closed: true } | { closed: false; open: number; close: number } | null;

/** A shop's hours on one date: a special day wins over the week; null when the shop never set hours. */
function hoursOn(week: DayHours[] | null, specials: SpecialDay[], date: string): DayOpen {
  const special = specials.find((s) => s.date === date);
  if (special) {
    if (special.isClosed) return { closed: true };
    const open = special.opensAt ? parseClock(special.opensAt) : null;
    const close = special.closesAt ? parseClock(special.closesAt) : null;
    if (open !== null && close !== null) return { closed: false, open, close };
  }
  const day = week?.find((d) => d.day === weekdayOf(date));
  if (!day) return null;
  return day.closed ? { closed: true } : { closed: false, open: day.open, close: day.close };
}

export interface ShopHoursInput {
  week: DayHours[] | null;
  specials: SpecialDay[];
}

/**
 * The next days every shop in the cart is open (B4: closed days can't be
 * chosen). Today is offered while the shops stay open long enough, and says
 * by when: "Today, by 17:00". Shops that never set hours don't restrict.
 */
export function collectDays(shops: ShopHoursInput[], now = new Date(), choices = COLLECT_CHOICES): CollectDay[] {
  const { date: today, minutes } = lusakaNow(now);
  const days: CollectDay[] = [];
  for (let i = 0; i < COLLECT_LOOKAHEAD_DAYS && days.length < choices; i++) {
    const date = addDays(today, i);
    const hours = shops.map((s) => hoursOn(s.week, s.specials, date));
    if (hours.some((h) => h?.closed)) continue;
    const closes = hours.flatMap((h) => (h && !h.closed ? [h.close <= h.open ? h.close + 1440 : h.close] : []));
    if (i === 0) {
      const earliest = closes.length ? Math.min(...closes) : null;
      if (earliest !== null && earliest - minutes < TODAY_MARGIN_MIN) continue;
      days.push({ date, label: earliest === null ? "Today" : `Today, by ${clock(earliest)}` });
      continue;
    }
    days.push({ date, label: formatDate(`${date}T12:00:00Z`, now) });
  }
  return days;
}

/** When the shop closes on a date ("17:30"); null when it is closed, open past midnight, or never set its hours. */
export function closesOn({ week, specials }: ShopHoursInput, date: string): string | null {
  const h = hoursOn(week, specials, date);
  return h && !h.closed && h.close > h.open ? clock(h.close) : null;
}

/**
 * When a closed shop next opens; null when it is open now, or when its hours
 * don't say (never set, or no open day in the next two weeks).
 */
export function nextOpening({ week, specials }: ShopHoursInput, now = new Date()): Date | null {
  const { date: today, minutes } = lusakaNow(now);
  // Open past midnight: last night's hours can still be running.
  const last = hoursOn(week, specials, addDays(today, -1));
  if (last && !last.closed && last.close <= last.open && minutes < last.close) return null;
  for (let i = 0; i <= COLLECT_LOOKAHEAD_DAYS; i++) {
    const date = addDays(today, i);
    const h = hoursOn(week, specials, date);
    if (!h) return null;
    if (h.closed) continue;
    if (i === 0 && minutes >= h.open) {
      if (h.close <= h.open || minutes < h.close) return null;
      continue;
    }
    return new Date(new Date(`${date}T00:00:00+02:00`).getTime() + h.open * 60_000);
  }
  return null;
}

function todayLine(week: DayHours[] | null, specials: SpecialDay[], now = new Date()): string | null {
  const { date, minutes } = lusakaNow(now);
  const h = hoursOn(week, specials, date);
  if (!h) return null;
  if (h.closed) return "Closed today";
  const overnight = h.close <= h.open;
  if (!overnight && minutes >= h.close) return "Closed for today";
  if (!overnight && minutes < h.open) return `Open today ${clock(h.open)}–${clock(h.close)}`;
  return `Open today until ${clock(h.close)}`;
}

/* ------------------------------------------------------------- The check */

const SHOP_SELECT = {
  id: true,
  name: true,
  status: true,
  profileImageUrl: true,
  hours: true,
  contactPhone: true,
  contactWhatsapp: true,
  physicalAddress: true,
  latitude: true,
  longitude: true,
  location: { select: { name: true, slug: true } },
  specialDays: { where: { date: { gte: new Date(Date.now() - 86_400_000) } }, select: { date: true, isClosed: true, opensAt: true, closesAt: true } },
} satisfies Prisma.ShopSelect;

/** Merge repeats of the same product and version. */
function mergeLines(lines: CartLineInput[]): CartLineInput[] {
  const merged = new Map<string, CartLineInput>();
  for (const line of lines) {
    const existing = merged.get(lineKey(line));
    if (existing) existing.quantity = Math.min(MAX_QUANTITY, existing.quantity + line.quantity);
    else merged.set(lineKey(line), { ...line });
  }
  return [...merged.values()];
}

export async function checkCart(input: CartLineInput[], now = new Date()): Promise<CartCheck> {
  const lines = mergeLines(input);
  const productIds = [...new Set(lines.map((l) => l.productId))];
  const products = await prisma.product.findMany({
    where: { id: { in: productIds } },
    select: {
      id: true,
      name: true,
      slug: true,
      price: true,
      originalPrice: true,
      stock: true,
      isAvailable: true,
      imagesUrl: true,
      optionNames: true,
      isService: true,
      trackStock: true,
      shopId: true,
      variants: { select: { id: true, label: true, options: true, price: true, stock: true, isAvailable: true } },
    },
  });
  const byId = new Map(products.map((p) => [p.id, p]));
  const shopIds = [...new Set(products.map((p) => p.shopId))];
  const [shopRows, availability, promos] = await Promise.all([
    prisma.shop.findMany({ where: { id: { in: shopIds }, ...LIVE_SHOP }, select: SHOP_SELECT }),
    getShopsAvailability(shopIds),
    activePromotions(productIds),
  ]);

  const shops: CheckedShop[] = [];
  const hoursByShop = new Map<string, ShopHoursInput>();
  for (const shop of shopRows) {
    const a = availability.get(shop.id);
    if (!a?.browsable) continue;
    const week = readShopWeek(shop.hours);
    const specials = shop.specialDays.map((d) => ({ date: d.date.toISOString().slice(0, 10), isClosed: d.isClosed, opensAt: d.opensAt, closesAt: d.closesAt }));
    hoursByShop.set(shop.id, { week, specials });
    const contact = redactShopContact(shop, a);
    shops.push({
      id: shop.id,
      name: shop.name,
      logo: shop.profileImageUrl || null,
      verified: shop.status === "Verified",
      market: shop.location,
      address: contact.physicalAddress || null,
      status: a.trading ? shopStatus(week, specials, now) : null,
      today: a.trading ? todayLine(week, specials, now) : null,
      opensAt: a.trading ? (nextOpening({ week, specials }, now)?.toISOString() ?? null) : null,
      trading: a.trading,
      reason: a.trading ? null : a.reason || "This shop isn't taking orders right now.",
    });
  }
  const liveShops = new Map(shops.map((s) => [s.id, s]));

  const checked: CheckedLine[] = lines.map((line) => {
    const product = byId.get(line.productId);
    const shop = product ? liveShops.get(product.shopId) : undefined;
    const base = {
      key: lineKey(line),
      productId: line.productId,
      variantId: line.variantId,
      quantity: 0,
      name: product?.name ?? "",
      slug: product?.slug ?? null,
      photo: product?.imagesUrl[0] ?? null,
      price: 0,
      wasPrice: null,
      stock: 0,
      uncounted: Boolean(product && !countsStock(product)),
      variantLabel: null,
      variantText: null,
      hasOptions: Boolean(product?.optionNames.length),
    };
    if (!product || !shop) return { ...base, state: "unavailable" as const };

    const promo = promos.get(product.id);
    const normal = promo ? Number(promo.normalPrice) : product.originalPrice === null ? null : Number(product.originalPrice);
    const hasOptions = product.optionNames.length > 0 && product.variants.length > 0;
    const variant = line.variantId ? product.variants.find((v) => v.id === line.variantId) : undefined;
    // A running promotion sets the price of every version, as on the product page.
    const price = promo ? Number(promo.promoPrice) : variant?.price != null ? Number(variant.price) : Number(product.price);
    const priced = {
      ...base,
      price,
      wasPrice: normal !== null && normal > price ? normal : null,
      variantLabel: variant?.label ?? null,
      variantText: variant ? variantText(readOptions(variant.options), variant.label) : null,
      hasOptions,
    };
    if (!product.isAvailable || !shop.trading) return { ...priced, state: "unavailable" as const };
    if (hasOptions && !variant) return { ...priced, state: "choose" as const };
    // A version can't be bought on a product that no longer has options.
    if (!hasOptions && line.variantId) return { ...priced, state: "choose" as const };
    if (!countsStock(product)) {
      if (variant && !variant.isAvailable) return { ...priced, stock: 0, state: "sold_out" as const };
      const quantity = Math.min(line.quantity, UNCOUNTED_MAX);
      return { ...priced, stock: UNCOUNTED_MAX, quantity, state: quantity < line.quantity ? ("reduced" as const) : ("ok" as const) };
    }
    const stock = variant ? (variant.isAvailable ? variant.stock : 0) : product.stock;
    if (stock <= 0) return { ...priced, stock: 0, state: "sold_out" as const };
    if (stock < line.quantity) return { ...priced, stock, quantity: stock, state: "reduced" as const };
    return { ...priced, stock, quantity: line.quantity, state: "ok" as const };
  });

  // Collect days only count shops the buyer is ordering from.
  const orderingShops = new Set(checked.filter((l) => l.quantity > 0).map((l) => byId.get(l.productId)!.shopId));
  const days = collectDays([...orderingShops].flatMap((id) => (hoursByShop.has(id) ? [hoursByShop.get(id)!] : [])), now);
  return { lines: checked, shops, collectDays: days };
}

/* ------------------------------------------------------------- Placing */

export type PaymentChoice = "cash" | "mobile_money";

export interface PlaceInput {
  customerId: string;
  /** The lines being ordered, each with the price the buyer saw. */
  lines: (CartLineInput & { price: number })[];
  collectBy: string | null;
  name: string;
  phone: string;
  payment: PaymentChoice;
  note: string | null;
}

export interface PlacedOrder {
  id: string;
  shopId: string;
  shopName: string;
  shopOwnerId: string;
  itemCount: number;
  total: number;
  confirmBy: Date;
}

export class CartChangedError extends Error {
  constructor(public check: CartCheck) {
    super("cart_changed");
  }
}

export class CollectDayError extends Error {
  constructor(public check: CartCheck) {
    super("collect_day");
  }
}

/**
 * One order per shop, all or none: stock is taken for every line inside one
 * transaction, so a line that sold out a moment ago stops the whole checkout
 * and the buyer sees the cart as it is now instead of half their orders.
 */
export async function placeOrders(input: PlaceInput, now = new Date()): Promise<PlacedOrder[]> {
  const lines = mergeLines(input.lines);
  const seenPrice = new Map(input.lines.map((l) => [lineKey(l), l.price]));
  const check = await checkCart(lines, now);
  const changed = check.lines.some(
    (l) => l.state !== "ok" || Math.round(l.price * 100) !== Math.round((seenPrice.get(l.key) ?? -1) * 100)
  );
  if (changed) throw new CartChangedError(check);
  if (check.collectDays.length && !check.collectDays.some((d) => d.date === input.collectBy)) throw new CollectDayError(check);
  const collectBy = check.collectDays.length && input.collectBy ? new Date(`${input.collectBy}T00:00:00Z`) : null;

  const products = await prisma.product.findMany({
    where: { id: { in: lines.map((l) => l.productId) } },
    select: { id: true, shopId: true, name: true, isService: true, trackStock: true, shop: { select: { name: true, ownerId: true, locationId: true, location: { select: { slug: true } } } } },
  });
  const productById = new Map(products.map((p) => [p.id, p]));
  const byShop = new Map<string, CheckedLine[]>();
  for (const line of check.lines) {
    const shopId = productById.get(line.productId)!.shopId;
    byShop.set(shopId, [...(byShop.get(shopId) ?? []), line]);
  }
  const config = await prisma.platformConfig.findUnique({ where: { key: "default" }, select: { commissionRate: true } });
  const commissionRate = config ? Number(config.commissionRate) : 0;
  const opensAt = new Map(check.shops.map((s) => [s.id, s.opensAt]));

  const created = await prisma.$transaction(
    async (tx) => {
      const orders: PlacedOrder[] = [];
      for (const [shopId, shopLines] of byShop) {
        const shop = productById.get(shopLines[0].productId)!.shop;
        for (const line of shopLines) {
          if (!countsStock(productById.get(line.productId)!)) {
            // Nothing to take, but it must still be for sale right now.
            const live = line.variantId
              ? await tx.productVariant.count({ where: { id: line.variantId, productId: line.productId, isAvailable: true, product: { isAvailable: true } } })
              : await tx.product.count({ where: { id: line.productId, isAvailable: true } });
            if (live !== 1) throw new Error("checkout_inventory_conflict");
          } else if (line.variantId) {
            const taken = await tx.productVariant.updateMany({
              where: { id: line.variantId, productId: line.productId, isAvailable: true, stock: { gte: line.quantity } },
              data: { stock: { decrement: line.quantity } },
            });
            if (taken.count !== 1) throw new Error("checkout_inventory_conflict");
            // The product's own stock is the total of its versions; keep it in step
            // where it can be (the product form keeps them equal from Phase 5).
            await tx.product.updateMany({ where: { id: line.productId, stock: { gte: line.quantity } }, data: { stock: { decrement: line.quantity } } });
          } else {
            const taken = await tx.product.updateMany({
              where: { id: line.productId, isAvailable: true, stock: { gte: line.quantity } },
              data: { stock: { decrement: line.quantity } },
            });
            if (taken.count !== 1) throw new Error("checkout_inventory_conflict");
          }
        }
        const subtotalCents = shopLines.reduce((sum, l) => sum + Math.round(l.price * 100) * l.quantity, 0);
        const subtotal = subtotalCents / 100;
        // A closed shop can't answer: its hour starts when it opens.
        const opens = opensAt.get(shopId);
        const confirmBy = new Date((opens ? new Date(opens) : now).getTime() + CONFIRM_WITHIN_MS);
        const order = await tx.order.create({
          data: {
            customerId: input.customerId,
            shopId,
            status: "OrderPlaced",
            deliveryMethod: "Pickup",
            subtotal,
            deliveryFee: 0,
            total: subtotal,
            paymentMethod: input.payment === "mobile_money" ? "MobileMoney" : "Cash",
            commissionRate,
            commissionAmount: Math.round(subtotal * commissionRate * 100) / 100,
            locationId: shop.locationId,
            locationSlug: shop.location?.slug,
            customerName: input.name,
            customerPhone: input.phone,
            notes: input.note,
            confirmBy,
            collectBy,
            items: {
              create: shopLines.map((l) => ({
                productId: l.productId,
                variantId: l.variantId,
                variantLabel: l.variantLabel,
                productName: l.name,
                quantity: l.quantity,
                unitPrice: l.price,
              })),
            },
            // Pickup orders are paid to the shop in person; nothing is held.
            escrow: { create: { status: "Cash", amount: subtotal, goodsAmount: subtotal, deliveryFee: 0, reference: `esc_${crypto.randomUUID().replace(/-/g, "").slice(-10)}` } },
          },
          select: { id: true },
        });
        orders.push({
          id: order.id,
          shopId,
          shopName: shop.name,
          shopOwnerId: shop.ownerId,
          itemCount: shopLines.reduce((sum, l) => sum + l.quantity, 0),
          total: subtotal,
          confirmBy,
        });
      }
      return orders;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20_000 }
  );
  return created;
}
