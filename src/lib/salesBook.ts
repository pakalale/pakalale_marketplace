import type { OrderPaymentMethod } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { shortOrderId } from "@/lib/format";
import { lusakaNow } from "@/lib/openingHours";
import { ownShop } from "@/lib/shopHome";
import { countsStock } from "@/lib/stockCount";

/**
 * The sales book (Phase 5e): every sale the shop made, from Pakalale orders
 * (once collected: `saleRecordedAt`) and walk-ins it records itself. A walk-in
 * sale takes stock like an order does and can be undone for 10 minutes.
 */

const DAY = 86_400_000;
export const UNDO_MINUTES = 10;

export type PayKey = "cash" | "airtel_money" | "mtn_momo" | "zamtel_kwacha" | "mobile_money";
const PAY: Record<OrderPaymentMethod, PayKey> = { Cash: "cash", AirtelMoney: "airtel_money", MtnMomo: "mtn_momo", ZamtelKwacha: "zamtel_kwacha", MobileMoney: "mobile_money" };
const PAY_IN: Partial<Record<string, OrderPaymentMethod>> = { cash: "Cash", airtel_money: "AirtelMoney", mtn_momo: "MtnMomo", zamtel_kwacha: "ZamtelKwacha" };

export interface SaleEntry {
  id: string;
  kind: "order" | "walk_in";
  at: string;
  item: string;
  quantity: number;
  paidWith: PayKey;
  amount: number;
  /** The order it came from, for "Order #E52A12". */
  orderId: string | null;
  /** Walk-ins only, while they can still be undone. */
  undoUntil: string | null;
}

export interface SalesSummary {
  total: number;
  count: number;
  cash: number;
  mobileMoney: number;
  orders: { total: number; count: number };
}

// Lusaka has no daylight saving: its midnight is always 22:00 UTC the day before.
export const lusakaDay = (key: string) => new Date(`${key}T00:00:00+02:00`);

/** [from, to) for Today, This week (from Monday), this month, or two picked days. */
export function rangeFor(range: string, now = new Date(), from?: string | null, to?: string | null): { from: Date; to: Date } | null {
  const today = lusakaNow(now).date;
  const tomorrow = new Date(lusakaDay(today).getTime() + DAY);
  if (range === "today") return { from: lusakaDay(today), to: tomorrow };
  if (range === "week") {
    const weekday = (lusakaDay(today).getUTCDay() + 1) % 7; // Lusaka midnight is 22:00 UTC the day before
    const sinceMonday = (weekday + 6) % 7;
    return { from: new Date(lusakaDay(today).getTime() - sinceMonday * DAY), to: tomorrow };
  }
  if (range === "month") return { from: lusakaDay(`${today.slice(0, 7)}-01`), to: tomorrow };
  if (range === "dates") {
    const ok = (d?: string | null) => Boolean(d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(lusakaDay(d).getTime()));
    if (!ok(from) || !ok(to) || (from as string) > (to as string)) return null;
    return { from: lusakaDay(from as string), to: new Date(lusakaDay(to as string).getTime() + DAY) };
  }
  return null;
}

function orderLine(items: { productName: string; variantLabel: string | null; quantity: number }[]) {
  if (items.length === 1) {
    const i = items[0];
    return { item: i.variantLabel ? `${i.productName} · ${i.variantLabel}` : i.productName, quantity: i.quantity };
  }
  const units = items.reduce((n, i) => n + i.quantity, 0);
  return { item: `${items[0].productName} and ${items.length - 1} more`, quantity: units };
}

async function entriesIn(shopId: string, from: Date, to: Date, now: Date): Promise<SaleEntry[]> {
  const [orders, walkIns] = await Promise.all([
    prisma.order.findMany({
      where: { shopId, saleRecordedAt: { gte: from, lt: to } },
      select: { id: true, total: true, saleRecordedAt: true, paymentMethod: true, collectedPaymentMethod: true, items: { select: { productName: true, variantLabel: true, quantity: true } } },
    }),
    prisma.walkInSale.findMany({
      where: { shopId, undoneAt: null, createdAt: { gte: from, lt: to } },
      select: { id: true, productName: true, quantity: true, total: true, paymentMethod: true, createdAt: true },
    }),
  ]);
  const undoMs = UNDO_MINUTES * 60_000;
  return [
    ...orders.map((o) => ({
      id: o.id,
      kind: "order" as const,
      at: (o.saleRecordedAt as Date).toISOString(),
      ...orderLine(o.items),
      paidWith: PAY[o.collectedPaymentMethod ?? o.paymentMethod],
      amount: Number(o.total),
      orderId: o.id,
      undoUntil: null,
    })),
    ...walkIns.map((w) => {
      const until = w.createdAt.getTime() + undoMs;
      return {
        id: w.id,
        kind: "walk_in" as const,
        at: w.createdAt.toISOString(),
        item: w.productName,
        quantity: w.quantity,
        paidWith: PAY[w.paymentMethod],
        amount: Number(w.total),
        orderId: null,
        undoUntil: until > now.getTime() ? new Date(until).toISOString() : null,
      };
    }),
  ].sort((a, b) => b.at.localeCompare(a.at));
}

function summarise(entries: SaleEntry[]): SalesSummary {
  const s: SalesSummary = { total: 0, count: 0, cash: 0, mobileMoney: 0, orders: { total: 0, count: 0 } };
  for (const e of entries) {
    s.total += e.amount;
    s.count += 1;
    if (e.paidWith === "cash") s.cash += e.amount;
    else s.mobileMoney += e.amount;
    if (e.kind === "order") {
      s.orders.total += e.amount;
      s.orders.count += 1;
    }
  }
  return s;
}

export interface SalesBookData {
  /** Lusaka's today, for the "Today" headings. */
  today: string;
  month: { label: string; summary: SalesSummary };
  from: string;
  to: string;
  entries: SaleEntry[];
  summary: SalesSummary;
}

/** The month so far (the card at the top) and the sales in the chosen range. */
export async function salesBook(ownerId: string, range: { from: Date; to: Date }, source: "all" | "orders" | "walk_in" = "all"): Promise<SalesBookData | null> {
  const shop = await ownShop(ownerId);
  if (!shop) return null;
  const now = new Date();
  const month = rangeFor("month", now)!;
  const [monthEntries, entries] = await Promise.all([entriesIn(shop.id, month.from, month.to, now), entriesIn(shop.id, range.from, range.to, now)]);
  const shown = source === "all" ? entries : entries.filter((e) => e.kind === (source === "orders" ? "order" : "walk_in"));
  return {
    today: lusakaNow(now).date,
    month: { label: month.from.toLocaleDateString("en-GB", { month: "long", timeZone: "Africa/Lusaka" }), summary: summarise(monthEntries) },
    from: lusakaNow(range.from).date,
    to: lusakaNow(new Date(range.to.getTime() - 1)).date,
    entries: shown,
    summary: summarise(shown),
  };
}

export class SaleError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export interface WalkInInput {
  productId?: string | null;
  variantId?: string | null;
  /** Only for something that isn't one of the shop's products. */
  name?: string | null;
  quantity: number;
  total: number;
  payment: string;
}

/** Record a walk-in sale; counted stock goes down in the same transaction. */
export async function recordWalkIn(ownerId: string, input: WalkInInput) {
  const shop = await ownShop(ownerId);
  if (!shop) throw new SaleError("You don't have a shop yet", 404, "NO_SHOP");
  const payment = PAY_IN[input.payment];
  if (!payment) throw new SaleError("Choose how they paid", 400);
  const quantity = Math.floor(Number(input.quantity));
  if (!Number.isFinite(quantity) || quantity < 1 || quantity > 9999) throw new SaleError("How many must be between 1 and 9,999", 400);
  const total = Math.round(Number(input.total) * 100) / 100;
  if (!Number.isFinite(total) || total < 0 || total > 10_000_000) throw new SaleError("Enter the total they paid", 400);

  return prisma.$transaction(async (tx) => {
    let productId: string | null = null;
    let productName = (input.name ?? "").trim().slice(0, 120);
    let unitCost: number | null = null;
    if (input.productId) {
      const p = await tx.product.findFirst({
        where: { id: input.productId, shopId: shop.id },
        select: { id: true, name: true, stock: true, isService: true, trackStock: true, costPrice: true, variants: { select: { id: true, label: true, stock: true } } },
      });
      if (!p) throw new SaleError("That product isn't in your shop", 404);
      productId = p.id;
      productName = p.name;
      unitCost = p.costPrice === null ? null : Number(p.costPrice);
      const variant = input.variantId ? p.variants.find((v) => v.id === input.variantId) : null;
      if (p.variants.length && !variant) throw new SaleError("Choose which one they bought", 400, "CHOOSE_VERSION");
      // The label goes in the name: undo finds the version by it, as product
      // edits do (labels are unique within a product).
      if (variant) productName = `${p.name} · ${variant.label}`;
      if (countsStock(p)) {
        const have = variant ? variant.stock : p.stock;
        if (have < quantity) throw new SaleError(have ? `Only ${have} in stock. Update the stock first if you have more.` : "This is sold out here. Update the stock first if you have more.", 409, "NOT_ENOUGH", { stock: have });
        // Guarded decrements: two quick sales can't take the same last item.
        const took = await tx.product.updateMany({ where: { id: p.id, stock: { gte: quantity } }, data: { stock: { decrement: quantity } } });
        if (took.count !== 1) throw new SaleError("The stock just changed. Try again.", 409, "NOT_ENOUGH");
        if (variant) {
          const v = await tx.productVariant.updateMany({ where: { id: variant.id, stock: { gte: quantity } }, data: { stock: { decrement: quantity } } });
          if (v.count !== 1) throw new SaleError("The stock just changed. Try again.", 409, "NOT_ENOUGH");
        }
      }
    } else if (productName.length < 2) {
      throw new SaleError("Say what you sold", 400);
    }
    const sale = await tx.walkInSale.create({
      data: {
        shopId: shop.id,
        productId,
        productName,
        quantity,
        unitPrice: Math.round((total / quantity) * 100) / 100,
        unitCost,
        total,
        paymentMethod: payment,
        recordedById: ownerId,
      },
      select: { id: true, createdAt: true },
    });
    return { id: sale.id, undoUntil: new Date(sale.createdAt.getTime() + UNDO_MINUTES * 60_000).toISOString() };
  });
}

/** Undo a walk-in sale within 10 minutes; its stock comes back. */
export async function undoWalkIn(ownerId: string, saleId: string) {
  const shop = await ownShop(ownerId);
  if (!shop) throw new SaleError("You don't have a shop yet", 404, "NO_SHOP");
  return prisma.$transaction(async (tx) => {
    const sale = await tx.walkInSale.findFirst({
      where: { id: saleId, shopId: shop.id },
      select: { id: true, productId: true, productName: true, quantity: true, createdAt: true, undoneAt: true },
    });
    if (!sale) throw new SaleError("Sale not found", 404);
    if (sale.undoneAt) return { ok: true };
    if (Date.now() - sale.createdAt.getTime() > UNDO_MINUTES * 60_000) throw new SaleError(`Sales can only be undone in the first ${UNDO_MINUTES} minutes`, 409, "TOO_LATE");
    const marked = await tx.walkInSale.updateMany({ where: { id: sale.id, undoneAt: null }, data: { undoneAt: new Date() } });
    if (marked.count !== 1) return { ok: true };
    if (sale.productId) {
      const p = await tx.product.findUnique({ where: { id: sale.productId }, select: { id: true, name: true, isService: true, trackStock: true, variants: { select: { id: true, label: true } } } });
      if (p && countsStock(p)) {
        await tx.product.update({ where: { id: p.id }, data: { stock: { increment: sale.quantity } } });
        const label = sale.productName.startsWith(`${p.name} · `) ? sale.productName.slice(p.name.length + 3) : null;
        const variant = label ? p.variants.find((v) => v.label === label) : null;
        if (variant) await tx.productVariant.update({ where: { id: variant.id }, data: { stock: { increment: sale.quantity } } });
      }
    }
    return { ok: true };
  });
}

const PAY_WORD: Record<PayKey, string> = { cash: "Cash", airtel_money: "Airtel Money", mtn_momo: "MTN MoMo", zamtel_kwacha: "Zamtel Kwacha", mobile_money: "Mobile money" };

/** The book as CSV for a spreadsheet: one row per sale, Lusaka times. */
export function salesCsv(entries: SaleEntry[]) {
  const cell = (v: string | number) => {
    const s = String(v);
    // Quote, and defuse cells a spreadsheet would run as a formula.
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) || safe !== s ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const rows = [["Date", "Time", "Item", "Quantity", "Paid by", "Source", "Amount (K)"]];
  for (const e of [...entries].reverse()) {
    const local = new Date(e.at);
    rows.push([
      lusakaNow(local).date,
      local.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Africa/Lusaka" }),
      e.item,
      String(e.quantity),
      PAY_WORD[e.paidWith],
      e.kind === "order" && e.orderId ? `Order ${shortOrderId(e.orderId)}` : "Walk-in",
      e.amount.toFixed(2),
    ]);
  }
  return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
